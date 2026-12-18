/**
 * Layer C · level-week card review (25 §4). Pure queue helpers + Mongo loader.
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  V2ItemStateModel,
  V2ItemWeightModel,
  V2OfficialDeckModel,
} from '@/lib/v2/mongo/models';
import { itemProgress, type ItemTarget } from '@/lib/v2/progress/itemProgress';
import { weightOrDefault } from '@/lib/v2/weights/lookup';
import { isIntensiveActive } from '@/lib/v2/progress/intensiveLadder';
import { createItemState } from '@/lib/v2/progress/srs';
import { costLinePastBudget } from './deckStudy';
import { LEVELS_TAB } from './importVocabLevels';
import { WORK_DECK_KEY, WORK_DECK_TAB } from './importWorkDeck';
import { chunkLevelsDecks } from './levelsWeekChunks';
import {
  loadTodayNewBudgetContext,
} from '@/lib/v2/practice/todayBudget';
import {
  remainingForSource,
  takeAutomaticSlots,
} from '@/lib/v2/practice/sharedNewBudget';
import {
  sortIdsByPriorityScore,
  type RankableCardState,
} from './sessionRank';
import { excludeWorkIdsFromLayerB } from './reviewLayers';
import type { CardFacePayload } from './curriculum';
import { toArDigits } from '@/lib/v2/formatAr';
import type { WeekProgressCounts } from './weekReviewCopy';

export type { WeekProgressCounts } from './weekReviewCopy';
export {
  weekReviewEndTitle,
  weekReviewButtonLabel,
  weekProgressDeltaLine,
} from './weekReviewCopy';

export const WEEK_SESSION_CAP = 40;
export const WEEK_OPTIONAL_NEW = 10;

export type WeekReviewCardKind = 'due' | 'early' | 'new';

export type WeekReviewQueueCard = {
  item_id: string;
  kind: WeekReviewCardKind;
};

export type WeekReviewQueueResult = {
  cards: WeekReviewQueueCard[];
  /** Cards past the 40-cap (for «كمّل»). */
  leftover: number;
  /** Rated today elsewhere — shown as «N كارت اتراجع النهارده». */
  rated_today_skipped: number;
  before: WeekProgressCounts;
  /** Eligible due + early count (button number), before cap/offset. */
  reviewable_count: number;
};

function stageOf(doc: Record<string, unknown> | undefined): number {
  const n = Number(doc?.stage ?? 1);
  return [1, 2, 3, 4].includes(n) ? n : 1;
}

export function countWeekProgress(
  item_ids: string[],
  stateById: Map<string, Record<string, unknown> | undefined>,
  today: string,
  now: Date,
  target: ItemTarget = 'produce',
): WeekProgressCounts {
  let studied = 0;
  let learned = 0;
  for (const id of item_ids) {
    const p = itemProgress(stateById.get(id) ?? null, target, today, now);
    if (p.studied) studied += 1;
    if (p.learned) learned += 1;
  }
  return { studied, learned, total: item_ids.length };
}

/**
 * Pure: build week queue — due → studied-not-due (early) → optional new.
 * Cap 40 after offset. Learned excluded. Rated-today skipped+counted.
 */
export function buildWeekReviewQueue(opts: {
  item_ids: string[];
  /** Deck order for optional new (unseen). */
  deckOrderedIds: string[];
  stateById: Map<string, Record<string, unknown>>;
  rankState: Map<string, RankableCardState>;
  local_date: string;
  now: Date;
  includeNew: boolean;
  offset?: number;
  cap?: number;
  newCap?: number;
  workItemIds?: ReadonlySet<string>;
  workIntensive?: boolean;
  target?: ItemTarget;
}): WeekReviewQueueResult {
  const cap = opts.cap ?? WEEK_SESSION_CAP;
  const newCap = opts.newCap ?? WEEK_OPTIONAL_NEW;
  const offset = Math.max(0, opts.offset ?? 0);
  const target = opts.target ?? 'produce';
  const workIds = opts.workItemIds ?? new Set<string>();
  const intensive = Boolean(opts.workIntensive);

  const scoped = excludeWorkIdsFromLayerB(
    opts.item_ids,
    workIds,
    intensive,
  );
  const deckOrdered = excludeWorkIdsFromLayerB(
    opts.deckOrderedIds,
    workIds,
    intensive,
  );

  const before = countWeekProgress(
    scoped,
    opts.stateById,
    opts.local_date,
    opts.now,
    target,
  );

  const dueIds: string[] = [];
  const earlyIds: string[] = [];
  let rated_today_skipped = 0;

  for (const id of scoped) {
    const doc = opts.stateById.get(id);
    if (!doc) continue;
    const p = itemProgress(doc, target, opts.local_date, opts.now);
    if (p.learned) continue;
    if (doc.lastCardReviewLocalDate === opts.local_date) {
      rated_today_skipped += 1;
      continue;
    }
    if (p.due) {
      dueIds.push(id);
      continue;
    }
    // Studied not learned, not due yet → early review (stage 2–3).
    if (p.studied && !p.learned) {
      earlyIds.push(id);
    }
  }

  const dueRanked = sortIdsByPriorityScore(dueIds, opts.rankState, opts.now);
  const earlyRanked = sortIdsByPriorityScore(
    earlyIds,
    opts.rankState,
    opts.now,
  );

  const reviewParts: WeekReviewQueueCard[] = [
    ...dueRanked.map((item_id) => ({ item_id, kind: 'due' as const })),
    ...earlyRanked.map((item_id) => ({ item_id, kind: 'early' as const })),
  ];
  const reviewable_count = reviewParts.length;

  const cardsFull: WeekReviewQueueCard[] = [...reviewParts];
  if (opts.includeNew) {
    const unseen: string[] = [];
    for (const id of deckOrdered) {
      if (opts.stateById.has(id)) continue;
      if (workIds.has(id) && intensive) continue;
      unseen.push(id);
      if (unseen.length >= newCap) break;
    }
    for (const item_id of unseen) {
      cardsFull.push({ item_id, kind: 'new' });
    }
  }

  const sliced = cardsFull.slice(offset);
  const cards = sliced.slice(0, cap);
  const leftover = Math.max(0, sliced.length - cards.length);

  return {
    cards,
    leftover,
    rated_today_skipped,
    before,
    reviewable_count,
  };
}

export type WeekReviewSessionPayload = {
  deck_id: string;
  week: number;
  level: string;
  title_ar: string;
  title_tl: string;
  cards: Array<{
    item_id: string;
    kind: WeekReviewCardKind;
    face: CardFacePayload | null;
  }>;
  leftover: number;
  rated_today_skipped: number;
  before: WeekProgressCounts;
  reviewable_count: number;
  past_budget_line: string | null;
  include_new: boolean;
  offset: number;
  /** Never counts for streak (25 §4.3). */
  no_streak: true;
  early_review?: boolean;
  next_review_label?: string;
};

/**
 * Load level decks, resolve week N, build hydrated session.
 */
export async function buildWeekReviewSession(opts: {
  user_id: string;
  level: 'A1' | 'A2' | 'B1';
  week: number;
  local_date: string;
  timeZone?: string;
  now?: Date;
  includeNew?: boolean;
  offset?: number;
}): Promise<WeekReviewSessionPayload | null> {
  if (!mongoConfigured()) return null;
  await connectMongo();
  const now = opts.now ?? new Date();
  const weekNum = Math.max(1, Math.floor(opts.week));

  const decks = await V2OfficialDeckModel()
    .find({
      status: 'published',
      tab: LEVELS_TAB,
      level: opts.level,
    })
    .select({
      _id: 1,
      key: 1,
      title_tl: 1,
      title_ar: 1,
      item_ids: 1,
      topic_id: 1,
      topic_order: 1,
      deck_order: 1,
      level: 1,
    })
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
      _raw: d,
    })),
    6,
  );
  const chunk = chunks.find((c) => c.week === weekNum);
  if (!chunk) return null;

  const weekDecks = chunk.decks.map(
    (d) => (d as { _raw: (typeof pathOrdered)[0] })._raw,
  );
  const deckOrderedIds: string[] = [];
  const itemSet = new Set<string>();
  for (const d of weekDecks) {
    for (const id of ((d.item_ids ?? []) as string[]).map(String)) {
      if (!itemSet.has(id)) {
        itemSet.add(id);
        deckOrderedIds.push(id);
      }
    }
  }
  const item_ids = [...itemSet];

  const workDeck = await V2OfficialDeckModel()
    .findOne({ key: WORK_DECK_KEY, tab: WORK_DECK_TAB, status: 'published' })
    .select({ item_ids: 1, ladder: 1, intensive_until: 1 })
    .lean();
  const workIntensive = Boolean(workDeck && isIntensiveActive(workDeck, now));
  const workItemIds = new Set(
    workDeck
      ? ((workDeck.item_ids ?? []) as string[]).map(String)
      : [],
  );

  const states = await V2ItemStateModel()
    .find({ user_id: opts.user_id, item_id: { $in: item_ids } })
    .lean();
  const stateById = new Map(
    states.map((s) => [String(s.item_id), s as Record<string, unknown>]),
  );

  const weightDocs = await V2ItemWeightModel()
    .find({ item_id: { $in: item_ids }, lang: 'pt-PT' })
    .select({ item_id: 1, weight: 1 })
    .lean();
  const weightById = new Map(
    weightDocs.map((w) => [String(w.item_id), Number(w.weight)]),
  );

  const rankState = new Map<string, RankableCardState>();
  for (const id of item_ids) {
    const doc = stateById.get(id);
    const card = (doc?.card ?? {}) as Record<string, unknown>;
    rankState.set(id, {
      stage: stageOf(doc),
      consecutiveCorrect: Number(card.consecutiveCorrect ?? 0),
      dueAt: card.dueAt
        ? new Date(card.dueAt as string | Date).toISOString()
        : null,
      lastCardReviewLocalDate:
        typeof doc?.lastCardReviewLocalDate === 'string'
          ? doc.lastCardReviewLocalDate
          : null,
      weight: weightOrDefault(id, weightById.get(id)),
    });
  }

  const includeNew = Boolean(opts.includeNew);
  const built = buildWeekReviewQueue({
    item_ids,
    deckOrderedIds,
    stateById,
    rankState,
    local_date: opts.local_date,
    now,
    includeNew,
    offset: opts.offset,
    workItemIds,
    workIntensive,
  });

  let past_budget_line: string | null = null;
  const newIds = built.cards
    .filter((c) => c.kind === 'new')
    .map((c) => c.item_id);

  if (newIds.length > 0) {
    const ctx = await loadTodayNewBudgetContext({
      userId: opts.user_id,
      local_date: opts.local_date,
      timeZone: opts.timeZone ?? 'UTC',
      now,
    });
    const remaining = remainingForSource(
      ctx.ledger,
      ctx.effectiveAutomaticCap,
      'learner_picked',
    );
    // Use budget first; never blocked — cost line past budget.
    const withinBudget = Math.min(newIds.length, Math.max(0, remaining));
    if (withinBudget > 0) {
      await takeAutomaticSlots(opts.user_id, 'learner_picked', withinBudget, {
        local_date: opts.local_date,
        effectiveAutomaticCap: ctx.effectiveAutomaticCap,
      });
    }
    if (newIds.length > remaining) {
      past_budget_line = costLinePastBudget({
        extraNewCards: newIds.length - Math.max(0, remaining),
        avgReviewSeconds: 20,
        expectedReviewsNext7Days: 3,
      });
    }
    for (const id of newIds) {
      if (stateById.has(id)) continue;
      const blank = createItemState({
        user_id: opts.user_id,
        item_id: id,
        target_lang: 'pt-PT',
        introducedDay: 1,
      });
      blank.opt_in_card = true;
      await V2ItemStateModel().updateOne(
        { user_id: opts.user_id, item_id: id },
        { $setOnInsert: blank },
        { upsert: true },
      );
    }
  }

  const { hydrateCustomFaces } = await import('./session');
  const faces = await hydrateCustomFaces(built.cards.map((c) => c.item_id));

  const cards = built.cards.map((c) => ({
    item_id: c.item_id,
    kind: c.kind,
    face: faces.get(c.item_id) ?? null,
  }));

  return {
    deck_id: `week:${opts.level}:${weekNum}`,
    week: weekNum,
    level: opts.level,
    title_ar: `كروت الأسبوع ${toArDigits(weekNum)}`,
    title_tl: `Week ${weekNum}`,
    cards,
    leftover: built.leftover,
    rated_today_skipped: built.rated_today_skipped,
    before: built.before,
    reviewable_count: built.reviewable_count,
    past_budget_line,
    include_new: includeNew,
    offset: Math.max(0, opts.offset ?? 0),
    no_streak: true,
    next_review_label: 'بكرة',
  };
}

/**
 * Lightweight preview for week buttons — due + early counts only (no hydrate).
 */
export async function countWeekReviewable(opts: {
  user_id: string;
  level: 'A1' | 'A2' | 'B1';
  week: number;
  local_date: string;
  now?: Date;
}): Promise<number | null> {
  if (!mongoConfigured()) return null;
  await connectMongo();
  const now = opts.now ?? new Date();
  const weekNum = Math.max(1, Math.floor(opts.week));

  const decks = await V2OfficialDeckModel()
    .find({
      status: 'published',
      tab: LEVELS_TAB,
      level: opts.level,
    })
    .select({
      key: 1,
      item_ids: 1,
      topic_order: 1,
      deck_order: 1,
    })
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
      _raw: d,
    })),
    6,
  );
  const chunk = chunks.find((c) => c.week === weekNum);
  if (!chunk) return null;

  const weekDecks = chunk.decks.map(
    (d) => (d as { _raw: (typeof pathOrdered)[0] })._raw,
  );
  const item_ids: string[] = [];
  const seen = new Set<string>();
  for (const d of weekDecks) {
    for (const id of ((d.item_ids ?? []) as string[]).map(String)) {
      if (seen.has(id)) continue;
      seen.add(id);
      item_ids.push(id);
    }
  }

  const workDeck = await V2OfficialDeckModel()
    .findOne({ key: WORK_DECK_KEY, tab: WORK_DECK_TAB, status: 'published' })
    .select({ item_ids: 1, ladder: 1, intensive_until: 1 })
    .lean();
  const workIntensive = Boolean(workDeck && isIntensiveActive(workDeck, now));
  const workItemIds = new Set(
    workDeck
      ? ((workDeck.item_ids ?? []) as string[]).map(String)
      : [],
  );

  const states = await V2ItemStateModel()
    .find({ user_id: opts.user_id, item_id: { $in: item_ids } })
    .lean();
  const stateById = new Map(
    states.map((s) => [String(s.item_id), s as Record<string, unknown>]),
  );
  const rankState = new Map<string, RankableCardState>();
  for (const id of item_ids) {
    const doc = stateById.get(id);
    const card = (doc?.card ?? {}) as Record<string, unknown>;
    rankState.set(id, {
      stage: stageOf(doc),
      consecutiveCorrect: Number(card.consecutiveCorrect ?? 0),
      dueAt: card.dueAt
        ? new Date(card.dueAt as string | Date).toISOString()
        : null,
      lastCardReviewLocalDate:
        typeof doc?.lastCardReviewLocalDate === 'string'
          ? doc.lastCardReviewLocalDate
          : null,
    });
  }

  const built = buildWeekReviewQueue({
    item_ids,
    deckOrderedIds: item_ids,
    stateById,
    rankState,
    local_date: opts.local_date,
    now,
    includeNew: false,
    workItemIds,
    workIntensive,
  });
  return built.reviewable_count;
}
