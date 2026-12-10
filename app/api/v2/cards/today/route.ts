import { NextResponse } from 'next/server';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { mongoConfigured } from '@/lib/mongo';
import {
  hydrateCardFaces,
  loadPublishedFlashcardsThrough,
} from '@/lib/v2/decks';
import { isV2Enabled } from '@/lib/v2/flags';
import {
  countQueueAt,
  getOrCreateTodayCards,
  pruneUnhydratableCardsFromToday,
} from '@/lib/v2/progress/cardsStore';
import { endOfTomorrow } from '@/lib/v2/progress/localDate';
import {
  dayOverrideFromSearch,
  DEFAULT_TARGET_LANG,
  resolveLearnerDay,
} from '@/lib/v2/progress/learnerDay';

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
  const userId = user.id;
  const target_lang = user.target_lang || DEFAULT_TARGET_LANG;

  const url = new URL(req.url);
  const currentDay = await resolveLearnerDay(
    userId,
    url.searchParams.has('day')
      ? dayOverrideFromSearch(url.searchParams.get('day'))
      : null,
    target_lang,
  );
  const tz =
    req.headers.get('x-timezone') ??
    url.searchParams.get('tz') ??
    'UTC';

  const { byId } = await loadPublishedFlashcardsThrough(currentDay);
  const items = [...byId.values()];
  let session = await getOrCreateTodayCards({
    user_id: userId,
    currentDay,
    timeZone: tz,
    target_lang,
    items,
  });
  const tomorrow = await countQueueAt({
    user_id: userId,
    currentDay,
    now: endOfTomorrow(new Date(), tz),
    items,
  });

  const faces = await hydrateCardFaces(
    session.queue.map((q) => q.item_id),
    currentDay,
  );

  const keepItemIds = new Set(
    session.queue
      .map((q) => q.item_id)
      .filter((id) => faces.has(id)),
  );
  if (keepItemIds.size < session.queue.length) {
    const pruned = await pruneUnhydratableCardsFromToday({
      user_id: userId,
      local_date: session.local_date,
      keepItemIds,
    });
    if (pruned) session = pruned;
  }

  const playable = session.queue.filter((q) => faces.has(q.item_id));
  const rated = playable.filter((q) => q.rating).length;
  const buckets: Record<string, number> = {
    recent: 0,
    weak: 0,
    older: 0,
    window: 0,
    maint: 0,
  };
  for (const q of playable) {
    buckets[q.bucket] = (buckets[q.bucket] ?? 0) + 1;
  }

  let return_after_break_line: string | null = null;
  try {
    const { loadTodayNewBudgetContext } = await import(
      '@/lib/v2/practice/todayBudget'
    );
    const ctx = await loadTodayNewBudgetContext({
      userId,
      local_date: session.local_date,
      timeZone: tz,
    });
    return_after_break_line = ctx.returnAfterBreakLine;
  } catch {
    // optional calm line
  }

  return NextResponse.json({
    local_date: session.local_date,
    status: session.status,
    current_day: currentDay,
    progress: { rated, total: playable.length },
    tomorrow,
    return_after_break_line,
    mix: buckets,
    cards: playable.map((q) => ({
      item_id: q.item_id,
      bucket: q.bucket,
      rating: q.rating ?? null,
      face: faces.get(q.item_id) ?? null,
    })),
    // Never expose backlog count
  });
}
