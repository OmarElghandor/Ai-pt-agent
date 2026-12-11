import { NextResponse } from 'next/server';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { buildCustomDeckSession } from '@/lib/v2/decks/session';
import { WORK_DECK_KEY, WORK_DECK_TAB } from '@/lib/v2/decks/importWorkDeck';
import { isV2Enabled } from '@/lib/v2/flags';
import { V2OfficialDeckModel } from '@/lib/v2/mongo/models';
import { isIntensiveActive } from '@/lib/v2/progress/intensiveLadder';
import type { NewCardSource } from '@/lib/v2/practice/newCardBudget';
import { userLocalDate } from '@/lib/v2/progress/userLocalDate';

export const runtime = 'nodejs';

export async function GET(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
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

  const { id } = await ctx.params;
  const deckRef = decodeURIComponent(id);
  const tz = req.headers.get('x-timezone') ?? user.timezone ?? 'Europe/Lisbon';
  const local_date = userLocalDate(tz);
  const sp = new URL(req.url).searchParams;
  const itemsParam = sp.get('items');
  const itemIds = itemsParam
    ? itemsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined;
  const group = sp.get('group')?.trim() || undefined;
  const browseAll = sp.get('browse') === '1';
  const earlyReview = sp.get('early') === '1';

  let newCardSource: NewCardSource = 'learner_picked';
  const bare = deckRef.startsWith('official:')
    ? deckRef.slice('official:'.length)
    : deckRef.startsWith('custom:')
      ? null
      : /^[a-f0-9]{24}$/i.test(deckRef)
        ? deckRef
        : null;
  if (bare && !browseAll && !earlyReview) {
    await connectMongo();
    const official = await V2OfficialDeckModel()
      .findById(bare)
      .select({ key: 1, tab: 1, ladder: 1, intensive_until: 1 })
      .lean();
    if (
      official &&
      official.key === WORK_DECK_KEY &&
      official.tab === WORK_DECK_TAB &&
      isIntensiveActive(official)
    ) {
      newCardSource = 'intensive';
    }
  }

  const session = await buildCustomDeckSession({
    user_id: user.id,
    deckRef,
    local_date,
    itemIds,
    group,
    newCardSource: browseAll || earlyReview ? undefined : newCardSource,
    browseAll,
    earlyReview,
    timeZone: tz,
  });
  if (!session) {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }
  return NextResponse.json(session);
}
