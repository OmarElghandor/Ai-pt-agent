import { NextResponse } from 'next/server';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  V2CustomDeckModel,
  V2ItemStateModel,
  V2OfficialDeckModel,
  V2UserDeckModel,
} from '@/lib/v2/mongo/models';
import { isV2Enabled } from '@/lib/v2/flags';
import { userLocalDate } from '@/lib/v2/progress/userLocalDate';
import { loadTodayNewBudgetContext } from '@/lib/v2/practice/todayBudget';
import { takeAutomaticSlots } from '@/lib/v2/practice/sharedNewBudget';

export const runtime = 'nodejs';

/** POST · «ضيفه للمذاكرة» while browsing — deck stays browsing (21 §6.4). */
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

  const body = (await req.json().catch(() => ({}))) as {
    deck_id?: string;
    item_id?: string;
    deck_kind?: 'custom' | 'official' | 'situation';
  };
  const deck_id = String(body.deck_id ?? '').trim();
  const item_id = String(body.item_id ?? '').trim();
  if (!deck_id || !item_id) {
    return NextResponse.json({ error: 'deck_id and item_id required' }, { status: 400 });
  }

  await connectMongo();
  const kind = body.deck_kind ?? 'official';
  let item_ids: string[] = [];
  if (kind === 'custom') {
    const deck = await V2CustomDeckModel().findById(deck_id).lean();
    if (!deck) return NextResponse.json({ error: 'not found' }, { status: 404 });
    item_ids = (deck.item_ids ?? []).map(String);
  } else {
    const deck = await V2OfficialDeckModel().findById(deck_id).lean();
    if (!deck) return NextResponse.json({ error: 'not found' }, { status: 404 });
    item_ids = (deck.item_ids ?? []).map(String);
  }
  if (!item_ids.includes(item_id)) {
    return NextResponse.json({ error: 'item not in deck' }, { status: 400 });
  }

  const existing = await V2ItemStateModel()
    .findOne({ user_id: user.id, item_id })
    .select({ item_id: 1 })
    .lean();
  if (existing) {
    return NextResponse.json({ ok: true, already_learned: true });
  }

  const tz = req.headers.get('x-timezone') ?? user.timezone ?? 'Europe/Lisbon';
  const local_date = userLocalDate(tz);
  const budget = await loadTodayNewBudgetContext({
    userId: user.id,
    local_date,
    timeZone: tz,
  });
  await takeAutomaticSlots(user.id, 'learner_picked', 1, {
    local_date,
    effectiveAutomaticCap: budget.effectiveAutomaticCap,
  });

  await V2UserDeckModel().findOneAndUpdate(
    { user_id: user.id, deck_id },
    {
      $addToSet: { picked_item_ids: item_id },
      $setOnInsert: {
        user_id: user.id,
        deck_id,
        deck_kind: kind,
        added_at: new Date(),
      },
    },
    { upsert: true, new: true },
  );

  return NextResponse.json({ ok: true, item_id, deck_id });
}