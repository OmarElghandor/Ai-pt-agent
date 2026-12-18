import { NextResponse } from 'next/server';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { mongoConfigured } from '@/lib/mongo';
import { isV2Enabled } from '@/lib/v2/flags';
import { userLocalDate } from '@/lib/v2/progress/userLocalDate';
import {
  buildWeekReviewSession,
  countWeekReviewable,
} from '@/lib/v2/decks/weekReviewSession';
import { chunkLevelsDecks } from '@/lib/v2/decks/levelsWeekChunks';
import { connectMongo } from '@/lib/mongo';
import { V2OfficialDeckModel } from '@/lib/v2/mongo/models';
import { LEVELS_TAB } from '@/lib/v2/decks/importVocabLevels';

export const runtime = 'nodejs';

function parseLevel(raw: string | null): 'A1' | 'A2' | 'B1' {
  if (raw === 'A2' || raw === 'B1') return raw;
  return 'A1';
}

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
  const tz = req.headers.get('x-timezone') ?? user.timezone ?? 'Europe/Lisbon';
  const local_date = userLocalDate(tz);
  const level = parseLevel(url.searchParams.get('level'));
  const week = Number(url.searchParams.get('week') ?? '0');
  const includeNew = url.searchParams.get('include_new') === '1';
  const offset = Number(url.searchParams.get('offset') ?? '0');
  const countsOnly = url.searchParams.get('counts') === '1';
  const progressOnly = url.searchParams.get('progress') === '1';

  if (countsOnly) {
    await connectMongo();
    const decks = await V2OfficialDeckModel()
      .find({ status: 'published', tab: LEVELS_TAB, level })
      .select({ key: 1, item_ids: 1, topic_order: 1, deck_order: 1 })
      .lean();
    const pathOrdered = [...decks]
      .filter((d) => String(d.key ?? '').includes('.d'))
      .sort((a, b) => {
        const to = Number(a.topic_order ?? 0) - Number(b.topic_order ?? 0);
        if (to !== 0) return to;
        return Number(a.deck_order ?? 0) - Number(b.deck_order ?? 0);
      });
    const chunks = chunkLevelsDecks(
      pathOrdered.map((d) => ({
        total: ((d.item_ids ?? []) as string[]).length,
        learned: 0,
      })),
      6,
    );
    const weeks: Record<string, number> = {};
    for (const c of chunks) {
      const n = await countWeekReviewable({
        user_id: user.id,
        level,
        week: c.week,
        local_date,
      });
      weeks[String(c.week)] = n ?? 0;
    }
    return NextResponse.json({ level, weeks });
  }

  if (!Number.isFinite(week) || week < 1) {
    return NextResponse.json({ error: 'invalid week' }, { status: 400 });
  }

  const session = await buildWeekReviewSession({
    user_id: user.id,
    level,
    week,
    local_date,
    timeZone: tz,
    includeNew,
    offset: Number.isFinite(offset) ? Math.max(0, Math.floor(offset)) : 0,
  });
  if (!session) {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }

  if (progressOnly) {
    return NextResponse.json({
      week: session.week,
      before: session.before,
      reviewable_count: session.reviewable_count,
    });
  }

  return NextResponse.json(session);
}
