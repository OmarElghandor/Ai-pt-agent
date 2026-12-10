/**
 * Learner «الشغل» tab home for the official work deck (20 §2.5 / T3 UI).
 */
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  V2ItemStateModel,
  V2OfficialDeckModel,
  V2UserDeckModel,
} from '@/lib/v2/mongo/models';
import { countHomeNumbers } from '@/lib/v2/progress/levels';
import type { ItemState } from '@/lib/v2/progress';
import { addDeckToUser } from './public';
import {
  deckNewCardsPerDay,
  newCardsByDayKey,
} from './session';
import { WORK_DECK_KEY, WORK_DECK_TAB } from './importWorkDeck';

export const WORK_DECK_NEW_PER_DAY = deckNewCardsPerDay();

/** Short chip labels for the work-deck group filter (20 §2.3). */
export const WORK_GROUP_CHIP_LABEL: Record<string, string> = {
  verbs: 'أفعال',
  instructions: 'تعليمات',
  class: 'الفصل',
  position: 'المكان',
  describe: 'وصف',
  things: 'حاجات',
};

export type WorkDeckGroupSummary = {
  id: string;
  title_ar: string;
  chip_ar: string;
  total: number;
  learned: number;
  due_today: number;
  new_today: number;
  item_ids: string[];
};

export type WorkDeckTabHome = {
  empty: boolean;
  deck_id: string | null;
  deck_ref: string | null;
  title_tl: string | null;
  title_ar: string | null;
  /** بتقولها N */
  said: number;
  /** بتفهمها M */
  understood: number;
  due_today: number;
  new_today: number;
  groups: WorkDeckGroupSummary[];
};

function levelsFromDoc(doc: Record<string, unknown>): ItemState['levels'] {
  const levels = (doc.levels ?? {}) as Record<string, unknown>;
  return {
    heard: Number(levels.heard ?? 0),
    understood: Number(levels.understood ?? 0),
    said: Number(levels.said ?? 0),
    used: Number(levels.used ?? 0),
  };
}

function isLearned(levels: ItemState['levels']): boolean {
  return (
    levels.said >= 2 || levels.understood >= 2 || levels.heard >= 2
  );
}

/** Split ids into due vs unseen for today's work-deck session preview. */
export function splitDueAndUnseen(
  ids: string[],
  stateById: Map<string, ItemState>,
  now: Date,
): { due: number; unseen: number } {
  let due = 0;
  let unseen = 0;
  for (const id of ids) {
    const st = stateById.get(id);
    if (!st) {
      unseen += 1;
      continue;
    }
    if (st.card.masteryLevel === 'mastered' && !st.card.knowCheckDueAt) {
      continue;
    }
    if (st.card.dueAt && new Date(st.card.dueAt) <= now) {
      due += 1;
    } else if (!st.card.dueAt) {
      due += 1;
    }
  }
  return { due, unseen };
}

function toItemState(doc: Record<string, unknown>): ItemState {
  const card = (doc.card ?? {}) as Record<string, unknown>;
  return {
    user_id: String(doc.user_id),
    item_id: String(doc.item_id),
    target_lang: String(doc.target_lang ?? 'pt-PT'),
    introducedDay: Number(doc.introducedDay ?? 1),
    usedCorrectlyIn: Array.isArray(doc.usedCorrectlyIn)
      ? (doc.usedCorrectlyIn as string[])
      : [],
    levels: levelsFromDoc(doc),
    skills: {},
    card: {
      interval: Number(card.interval ?? 0),
      dueAt: card.dueAt
        ? new Date(card.dueAt as string | Date).toISOString()
        : null,
      masteryLevel:
        card.masteryLevel === 'mastered' ? 'mastered' : 'learning',
      consecutiveCorrect: Number(card.consecutiveCorrect ?? 0),
      face: String(card.face ?? 'recognize'),
      knowCheckDueAt: card.knowCheckDueAt
        ? new Date(card.knowCheckDueAt as string | Date).toISOString()
        : null,
    },
    lastImplicitReviewLocalDate: null,
    weakToolIds: [],
    opt_in_card: true,
  };
}

export async function getWorkDeckTabHome(opts: {
  user_id: string;
  local_date: string;
  now?: Date;
  targetLang?: string;
}): Promise<WorkDeckTabHome> {
  const empty: WorkDeckTabHome = {
    empty: true,
    deck_id: null,
    deck_ref: null,
    title_tl: null,
    title_ar: null,
    said: 0,
    understood: 0,
    due_today: 0,
    new_today: 0,
    groups: [],
  };
  if (!mongoConfigured()) return empty;
  await connectMongo();

  const deck = await V2OfficialDeckModel()
    .findOne({
      target_lang: opts.targetLang ?? 'pt-PT',
      key: WORK_DECK_KEY,
      tab: WORK_DECK_TAB,
      status: 'published',
    })
    .lean();
  if (!deck) return empty;

  const deck_id = String(deck._id);
  await addDeckToUser({
    user_id: opts.user_id,
    deck_id,
    deck_kind: 'official',
  });

  const item_ids: string[] = Array.isArray(deck.item_ids)
    ? deck.item_ids.map(String)
    : [];
  const deckItems = Array.isArray(deck.items)
    ? (deck.items as Array<{ item_id?: string; group?: string }>)
    : [];
  const groupByItem = new Map<string, string>();
  for (const row of deckItems) {
    if (row?.item_id && row.group) {
      groupByItem.set(String(row.item_id), String(row.group));
    }
  }

  const groupsMeta = Array.isArray(deck.groups)
    ? (deck.groups as Array<{ id: string; title_ar: string }>)
    : [];

  const states = await V2ItemStateModel()
    .find({ user_id: opts.user_id, item_id: { $in: item_ids } })
    .lean();
  const stateById = new Map(
    states.map((d) => {
      const st = toItemState(d as unknown as Record<string, unknown>);
      return [st.item_id, st] as const;
    }),
  );

  const { says, understands } = countHomeNumbers([...stateById.values()]);

  const now = opts.now ?? new Date();
  const deckSplit = splitDueAndUnseen(item_ids, stateById, now);

  const userDeck = await V2UserDeckModel()
    .findOne({ user_id: opts.user_id, deck_id })
    .lean();
  const byDay =
    (userDeck?.new_cards_by_day as Record<string, number> | undefined) ?? {};
  const { loadTodayNewBudgetContext } = await import(
    '@/lib/v2/practice/todayBudget'
  );
  const { remainingForSource } = await import(
    '@/lib/v2/practice/sharedNewBudget'
  );
  const budgetCtx = await loadTodayNewBudgetContext({
    userId: opts.user_id,
    local_date: opts.local_date,
    now,
  });
  const intensiveActive =
    deck.ladder === 'intensive' &&
    deck.intensive_until != null &&
    new Date(deck.intensive_until as Date) >= now;
  const sharedCap = intensiveActive
    ? remainingForSource(
        budgetCtx.ledger,
        budgetCtx.effectiveAutomaticCap,
        'intensive',
      )
    : 0;
  const deckNewKey = newCardsByDayKey(opts.local_date);
  const deckNewSlots = Math.max(
    0,
    sharedCap - Number(byDay[deckNewKey] ?? 0),
  );
  const due_today = deckSplit.due;
  const new_today = Math.min(deckSplit.unseen, deckNewSlots);

  const groups: WorkDeckGroupSummary[] = groupsMeta.map((g) => {
    const ids = item_ids.filter((id) => groupByItem.get(id) === g.id);
    let learned = 0;
    for (const id of ids) {
      const st = stateById.get(id);
      if (st && isLearned(st.levels)) learned += 1;
    }
    const split = splitDueAndUnseen(ids, stateById, now);
    const groupNewKey = newCardsByDayKey(opts.local_date, g.id);
    const groupNewSlots = Math.max(
      0,
      sharedCap - Number(byDay[groupNewKey] ?? 0),
    );
    return {
      id: g.id,
      title_ar: g.title_ar,
      chip_ar: WORK_GROUP_CHIP_LABEL[g.id] ?? g.title_ar,
      total: ids.length,
      learned,
      due_today: split.due,
      new_today: Math.min(split.unseen, groupNewSlots),
      item_ids: ids,
    };
  });

  return {
    empty: false,
    deck_id,
    deck_ref: `official:${deck_id}`,
    title_tl: String(deck.title_tl ?? ''),
    title_ar: String(deck.title_ar ?? ''),
    said: says,
    understood: understands,
    due_today,
    new_today,
    groups,
  };
}
