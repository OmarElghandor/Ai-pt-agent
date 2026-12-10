/**
 * Unified daily card queue: due from all studying decks + budgeted new (U1 / U2 §6.1).
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  V2ItemStateModel,
  V2OfficialDeckModel,
  V2UserDeckModel,
} from '@/lib/v2/mongo/models';
import type { CardBucket, CardQueueEntry } from '@/lib/v2/progress';
import {
  allocateAutomaticNewSlots,
  backlogDueCapForDay,
  type NewCardSource,
} from '@/lib/v2/practice/newCardBudget';
import {
  loadTodayNewBudgetContext,
  persistDueCountSnapshot,
  type TodayNewBudgetContext,
} from '@/lib/v2/practice/todayBudget';
import {
  remainingForSource,
  takeAutomaticSlots,
} from '@/lib/v2/practice/sharedNewBudget';
import {
  currentPathDeckKey,
  normalizeStartingLevel,
  pickLevelsPathNewIds,
} from './levelsPath';
import { LEVELS_TAB } from './importVocabLevels';
import {
  includeDueFromDeckState,
  includeNewFromDeckState,
  normalizeDeckStudyState,
  orderStudyingDecks,
} from './deckStudy';
import { sortIdsByPriorityScore, type RankableCardState } from './sessionRank';
import { weightOrDefault } from '@/lib/v2/weights/lookup';
import { V2ItemWeightModel } from '@/lib/v2/mongo/models';
import { WORK_DECK_KEY, WORK_DECK_TAB } from './importWorkDeck';
import { isIntensiveActive } from '@/lib/v2/progress/intensiveLadder';
import { createItemState } from '@/lib/v2/progress/srs';

function stageOf(doc: Record<string, unknown> | undefined): number {
  const n = Number(doc?.stage ?? 1);
  return [1, 2, 3, 4].includes(n) ? n : 1;
}

export type UnifiedTodayExtras = {
  extraDue: string[];
  extraNew: string[];
  budget: TodayNewBudgetContext;
  returnAfterBreakLine: string | null;
};

/**
 * Pure: merge curriculum queue with deck due/new (dedupe; due before new).
 */
export function mergeTodayQueues(opts: {
  curriculum: CardQueueEntry[];
  extraDue: string[];
  extraNew: string[];
}): CardQueueEntry[] {
  const seen = new Set<string>();
  const out: CardQueueEntry[] = [];
  const push = (item_id: string, bucket: CardBucket) => {
    if (seen.has(item_id)) return;
    seen.add(item_id);
    out.push({ item_id, bucket });
  };
  for (const q of opts.curriculum) {
    push(q.item_id, q.bucket);
  }
  for (const id of opts.extraDue) push(id, 'window');
  for (const id of opts.extraNew) push(id, 'recent');
  return out;
}

export async function buildUnifiedTodayExtras(opts: {
  user_id: string;
  local_date: string;
  timeZone: string;
  now?: Date;
  /** Lesson item ids introduced today (automatic `lesson` source). */
  lessonNewIds?: string[];
}): Promise<UnifiedTodayExtras> {
  const emptyBudget = await loadTodayNewBudgetContext({
    userId: opts.user_id,
    local_date: opts.local_date,
    timeZone: opts.timeZone,
    now: opts.now,
  });
  if (!mongoConfigured()) {
    return {
      extraDue: [],
      extraNew: [],
      budget: emptyBudget,
      returnAfterBreakLine: emptyBudget.returnAfterBreakLine,
    };
  }
  await connectMongo();
  const now = opts.now ?? new Date();
  const budget = emptyBudget;

  const userDecks = await V2UserDeckModel()
    .find({ user_id: opts.user_id })
    .select({
      deck_id: 1,
      state: 1,
      started_at: 1,
      picked_item_ids: 1,
    })
    .lean();
  const stateByDeck = new Map(
    userDecks.map((d) => [String(d.deck_id), normalizeDeckStudyState(d.state)]),
  );
  const studyingOrder = orderStudyingDecks(
    userDecks.map((d) => ({
      deck_id: String(d.deck_id),
      started_at: d.started_at ?? null,
    })),
  );

  const officialDecks = await V2OfficialDeckModel()
    .find({ status: 'published' })
    .select({
      _id: 1,
      key: 1,
      tab: 1,
      item_ids: 1,
      level: 1,
      topic_id: 1,
      topic_order: 1,
      deck_order: 1,
      ladder: 1,
      intensive_until: 1,
    })
    .lean();

  const deckById = new Map(officialDecks.map((d) => [String(d._id), d]));

  const allItemIds = new Set<string>();
  for (const d of officialDecks) {
    for (const id of (d.item_ids ?? []) as string[]) allItemIds.add(String(id));
  }

  const states = await V2ItemStateModel()
    .find({ user_id: opts.user_id, item_id: { $in: [...allItemIds] } })
    .lean();
  const stateById = new Map(
    states.map((s) => [String(s.item_id), s as Record<string, unknown>]),
  );
  const introduced = new Set(stateById.keys());

  const rankState = new Map<string, RankableCardState>();
  for (const [id, doc] of stateById) {
    const card = (doc.card ?? {}) as Record<string, unknown>;
    rankState.set(id, {
      stage: stageOf(doc),
      consecutiveCorrect: Number(card.consecutiveCorrect ?? 0),
      dueAt: card.dueAt
        ? new Date(card.dueAt as string | Date).toISOString()
        : null,
      lastCardReviewLocalDate:
        typeof doc.lastCardReviewLocalDate === 'string'
          ? doc.lastCardReviewLocalDate
          : null,
    });
  }

  const weightDocs = await V2ItemWeightModel()
    .find({ item_id: { $in: [...allItemIds] }, lang: 'pt-PT' })
    .select({ item_id: 1, weight: 1 })
    .lean();
  const weightById = new Map(
    weightDocs.map((w) => [String(w.item_id), Number(w.weight)]),
  );
  for (const id of allItemIds) {
    if (!rankState.has(id)) {
      rankState.set(id, { weight: weightOrDefault(id, weightById.get(id)) });
    } else {
      const cur = rankState.get(id)!;
      cur.weight = weightOrDefault(id, weightById.get(id));
    }
  }

  const extraDue: string[] = [];
  const requested: Partial<Record<NewCardSource, number>> = {
    lesson: opts.lessonNewIds?.length ?? 0,
    intensive: 0,
    levels_path: 0,
  };

  let learnerPickedWant = 0;
  const learnerPickedIds: string[] = [];

  for (const deckId of studyingOrder) {
    const deck = deckById.get(deckId);
    if (!deck) continue;
    const st = stateByDeck.get(deckId) ?? 'none';
  const ids = ((deck.item_ids ?? []) as string[]).map(String);
    if (includeDueFromDeckState(st)) {
      for (const id of ids) {
        const doc = stateById.get(id);
        if (!doc) continue;
        if (doc.lastCardReviewLocalDate === opts.local_date) continue;
        const card = (doc.card ?? {}) as Record<string, unknown>;
        if (card.masteryLevel === 'mastered' && !card.knowCheckDueAt) continue;
        const dueAt = card.dueAt
          ? new Date(card.dueAt as string | Date)
          : null;
        if (!dueAt || dueAt <= now) extraDue.push(id);
      }
    }
    if (includeNewFromDeckState(st)) {
      for (const id of ids) {
        if (stateById.has(id)) continue;
        learnerPickedIds.push(id);
      }
    }
  }

  for (const ud of userDecks) {
    const deckId = String(ud.deck_id);
    const deck = deckById.get(deckId);
    if (!deck) continue;
    const ids = ((deck.item_ids ?? []) as string[]).map(String);
    const picked = Array.isArray(ud.picked_item_ids)
      ? (ud.picked_item_ids as string[]).map(String)
      : [];
    for (const id of picked) {
      if (!ids.includes(id)) continue;
      if (stateById.has(id)) continue;
      if (!learnerPickedIds.includes(id)) learnerPickedIds.push(id);
    }
  }

  // Work deck intensive share (not studying-state — global intensive ladder).
  const workDeck = officialDecks.find(
    (d) => d.key === WORK_DECK_KEY && d.tab === WORK_DECK_TAB,
  );
  if (workDeck && isIntensiveActive(workDeck)) {
    const ids = ((workDeck.item_ids ?? []) as string[]).map(String);
    let unseen = 0;
    for (const id of ids) {
      if (!stateById.has(id)) unseen += 1;
    }
    requested.intensive = unseen;
  }

  // Levels path new candidates
  const levelsDecks = officialDecks
    .filter((d) => d.tab === LEVELS_TAB)
    .map((d) => ({
      key: String(d.key ?? ''),
      level: (String(d.level ?? 'A1') as 'A1' | 'A2' | 'B1') || 'A1',
      topic_id: String(d.topic_id ?? ''),
      topic_order: Number(d.topic_order ?? 0),
      deck_order: Number(d.deck_order ?? 0),
      item_ids: ((d.item_ids ?? []) as string[]).map(String),
    }))
    .filter((d) => d.key.includes('.d'));

  const { getAuthDb } = await import('@/lib/v2/auth/getAuthDb');
  const { findV2UserDoc } = await import('@/lib/v2/auth/v2UserDoc');
  const { normalizePractice } = await import('@/lib/v2/auth/types');
  let starting = normalizeStartingLevel('A1');
  try {
    const db = await getAuthDb();
    const userDoc = await findV2UserDoc(db, opts.user_id);
    const practice = normalizePractice(userDoc?.practice, {
      local_date: opts.local_date,
    });
    starting = normalizeStartingLevel(
      practice?.levels_starting_level ?? 'A1',
    );
  } catch {
    // default A1
  }

  const progress = new Map(
    [...stateById].map(([id, doc]) => [id, { stage: stageOf(doc) }]),
  );
  const pathCap = remainingForSource(
    budget.ledger,
    budget.effectiveAutomaticCap,
    'levels_path',
  );
  const pathNew = pickLevelsPathNewIds({
    decks: levelsDecks,
    starting,
    progress,
    introducedIds: introduced,
    cap: pathCap,
    scoreById: weightById,
  });
  requested.levels_path = pathNew.length;

  learnerPickedWant = learnerPickedIds.length;
  const alloc = allocateAutomaticNewSlots({
    effectiveCap: budget.effectiveAutomaticCap,
    requested: {
      lesson: requested.lesson,
      intensive: requested.intensive,
      levels_path: requested.levels_path,
    },
  });

  const extraNew: string[] = [];

  // Learner-picked first (21 §4.2.1) — never blocked by shrink.
  if (learnerPickedWant > 0) {
    const rankedPicked: string[] = [];
    for (const deckId of studyingOrder) {
      const deck = deckById.get(deckId);
      if (!deck || !includeNewFromDeckState(stateByDeck.get(deckId)!)) continue;
      const ids = ((deck.item_ids ?? []) as string[]).map(String);
      for (const id of ids) {
        if (!stateById.has(id)) rankedPicked.push(id);
      }
    }
    const ranked = sortIdsByPriorityScore(rankedPicked, rankState, now);
    if (ranked.length > 0) {
      await takeAutomaticSlots(opts.user_id, 'learner_picked', ranked.length, {
        local_date: opts.local_date,
        effectiveAutomaticCap: budget.effectiveAutomaticCap,
      });
      extraNew.push(...ranked);
    }
  }

  if (opts.lessonNewIds?.length && alloc.lesson > 0) {
    const want = Math.min(alloc.lesson, opts.lessonNewIds.length);
    await takeAutomaticSlots(opts.user_id, 'lesson', want, {
      local_date: opts.local_date,
      effectiveAutomaticCap: budget.effectiveAutomaticCap,
    });
    // Curriculum queue already carries lesson new cards — ledger only.
  }

  if (alloc.intensive > 0 && workDeck) {
    const taken = await takeAutomaticSlots(
      opts.user_id,
      'intensive',
      alloc.intensive,
      {
        local_date: opts.local_date,
        effectiveAutomaticCap: budget.effectiveAutomaticCap,
      },
    );
    const ids = ((workDeck.item_ids ?? []) as string[]).map(String);
    const unseen = ids.filter((id) => !stateById.has(id));
    const ranked = sortIdsByPriorityScore(unseen, rankState, now);
    extraNew.push(...ranked.slice(0, taken));
  }

  if (pathNew.length && alloc.levels_path > 0) {
    const taken = await takeAutomaticSlots(
      opts.user_id,
      'levels_path',
      alloc.levels_path,
      {
        local_date: opts.local_date,
        effectiveAutomaticCap: budget.effectiveAutomaticCap,
      },
    );
    extraNew.push(...pathNew.slice(0, taken));
    const currentKey = currentPathDeckKey(levelsDecks, starting, progress);
    if (currentKey) {
      const meta = officialDecks.find((d) => String(d.key) === currentKey);
      if (meta) {
        await V2UserDeckModel().updateOne(
          { user_id: opts.user_id, deck_id: String(meta._id) },
          {
            $set: {
              state: 'studying',
              started_at: now,
              paused_at: null,
              last_opened_at: now,
              last_mode: 'study',
            },
            $setOnInsert: {
              user_id: opts.user_id,
              deck_id: String(meta._id),
              deck_kind: 'official',
              added_at: now,
            },
          },
          { upsert: true },
        );
      }
    }
  }

  for (const id of extraNew) {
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

  let dueRanked = sortIdsByPriorityScore(
    [...new Set(extraDue)],
    rankState,
    now,
  );

  // After a break: spread overdue backlog over ≤3 days, highest scores first (21 §4.4).
  if (budget.daysAway >= 3 && !budget.backlogCleared && dueRanked.length > 0) {
    const spreadDayIndex = Math.min(2, Math.max(0, budget.daysAway - 3));
    const cap = backlogDueCapForDay({
      totalBacklog: dueRanked.length,
      spreadDayIndex,
    });
    dueRanked = dueRanked.slice(0, cap);
  }

  void persistDueCountSnapshot({
    userId: opts.user_id,
    local_date: opts.local_date,
    dueToday: budget.dueToday,
  });

  return {
    extraDue: dueRanked,
    extraNew: [...new Set(extraNew)],
    budget,
    returnAfterBreakLine: budget.returnAfterBreakLine,
  };
}