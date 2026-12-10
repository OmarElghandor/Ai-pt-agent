import { NextResponse } from 'next/server';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { mongoConfigured } from '@/lib/mongo';
import { isV2Enabled } from '@/lib/v2/flags';
import { localDateString } from '@/lib/v2/progress/localDate';
import {
  ackEveningSoftLock,
  ensureDailyReviewOnDeck,
  evaluateEveningAccess,
  loadDailyReviewHome,
  markEveningNotified,
  parseStoredDailyReview,
  queueForSlot,
  resolvePlaySlot,
} from '@/lib/v2/practice/dailyReviewStore';
import {
  EVENING_SOFT_LOCK_CONTINUE,
  EVENING_SOFT_LOCK_MESSAGE,
  EVENING_SOFT_LOCK_WAIT,
} from '@/lib/v2/practice/dailyReviewSession';
import { getOrCreateTodayCards } from '@/lib/v2/progress/cardsStore';
import {
  dayOverrideFromSearch,
  DEFAULT_TARGET_LANG,
  resolveLearnerDay,
} from '@/lib/v2/progress/learnerDay';
import {
  hydrateCardFaces,
  loadPublishedFlashcardsThrough,
} from '@/lib/v2/decks';
import { V2CardDeckModel } from '@/lib/v2/mongo/models';
import { connectMongo } from '@/lib/mongo';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  const user = await getCurrentV2User();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const url = new URL(req.url);
  const tz =
    req.headers.get('x-timezone') ??
    url.searchParams.get('tz') ??
    user.timezone ??
    'UTC';
  const local_date = localDateString(new Date(), tz);
  const target_lang = user.target_lang || DEFAULT_TARGET_LANG;
  const currentDay = await resolveLearnerDay(
    user.id,
    url.searchParams.has('day')
      ? dayOverrideFromSearch(url.searchParams.get('day'))
      : null,
    target_lang,
  );

  const play = url.searchParams.get('play');
  const slotParam = url.searchParams.get('session');

  // Ensure today cards + daily_review split exist
  const { byId } = await loadPublishedFlashcardsThrough(currentDay);
  const items = [...byId.values()];
  const session = await getOrCreateTodayCards({
    user_id: user.id,
    currentDay,
    timeZone: tz,
    target_lang,
    items,
  });
  await ensureDailyReviewOnDeck({
    user_id: user.id,
    local_date: session.local_date,
    queue: session.queue,
  });

  const home = await loadDailyReviewHome({
    user_id: user.id,
    local_date: session.local_date,
    timeZone: tz,
  });

  if (home?.evening_notification) {
    await markEveningNotified({
      user_id: user.id,
      local_date: session.local_date,
    });
  }

  if (!play) {
    return NextResponse.json({
      local_date: session.local_date,
      home,
      soft_lock: {
        message: EVENING_SOFT_LOCK_MESSAGE,
        continue_label: EVENING_SOFT_LOCK_CONTINUE,
        wait_label: EVENING_SOFT_LOCK_WAIT,
      },
    });
  }

  await connectMongo();
  const deck = await V2CardDeckModel()
    .findOne({ user_id: user.id, local_date: session.local_date })
    .lean();
  const stored = parseStoredDailyReview(
    (deck as { daily_review?: unknown } | null)?.daily_review,
  );
  if (!stored) {
    return NextResponse.json({ error: 'no_daily_review' }, { status: 404 });
  }

  const slot = resolvePlaySlot({
    morningStatus: stored.morning_status,
    eveningStatus: stored.evening_status,
    requested: slotParam === 'evening' ? 'evening' : slotParam === 'morning' ? 'morning' : null,
  });

  if (slot === 'evening') {
    const access = evaluateEveningAccess({
      stored,
      now: new Date(),
      localDate: session.local_date,
      timeZone: tz,
    });
    if (!access.ready) {
      return NextResponse.json(
        {
          error: 'evening_locked',
          soft_lock_needed: access.soft_lock_needed,
          soft_lock: {
            message: EVENING_SOFT_LOCK_MESSAGE,
            continue_label: EVENING_SOFT_LOCK_CONTINUE,
            wait_label: EVENING_SOFT_LOCK_WAIT,
          },
          unlock_at: access.unlock_at.toISOString(),
          home,
        },
        { status: 409 },
      );
    }
  }

  const queue = queueForSlot(stored, slot);
  const faces = await hydrateCardFaces(
    queue.map((q) => q.item_id),
    currentDay,
  );
  const ratedById = new Map(
    session.queue
      .filter((q) => q.rating)
      .map((q) => [q.item_id, q.rating] as const),
  );

  return NextResponse.json({
    local_date: session.local_date,
    session: slot,
    home,
    progress: {
      rated: queue.filter((q) => ratedById.has(q.item_id)).length,
      total: queue.length,
    },
    cards: queue.map((q) => ({
      item_id: q.item_id,
      bucket: q.bucket,
      rating: ratedById.get(q.item_id) ?? null,
      face: faces.get(q.item_id) ?? null,
    })),
  });
}

export async function POST(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  const user = await getCurrentV2User();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  let body: { action?: string; tz?: string } = {};
  try {
    body = (await req.json()) as { action?: string; tz?: string };
  } catch {
    body = {};
  }
  const tz = body.tz ?? user.timezone ?? 'UTC';
  const local_date = localDateString(new Date(), tz);

  if (body.action === 'ack_soft_lock') {
    const stored = await ackEveningSoftLock({
      user_id: user.id,
      local_date,
    });
    return NextResponse.json({ ok: true, daily_review: stored });
  }

  return NextResponse.json({ error: 'unknown_action' }, { status: 400 });
}
