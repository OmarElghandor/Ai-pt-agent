import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  V2CustomDeckModel,
  V2CustomItemModel,
  V2ItemStateModel,
  V2ItemWeightModel,
  V2OfficialDeckModel,
  V2UserDeckModel,
} from '@/lib/v2/mongo/models';
import type { ItemState } from '@/lib/v2/progress';
import { createItemState } from '@/lib/v2/progress/srs';
import {
  hydrateCardFaces,
  loadDayPlan,
  type CardFacePayload,
} from './curriculum';
import { getSituationCardItems } from './situationBank';
import { isCustomItemId } from './keys';
import {
  buildRankedSessionQueue,
  workDeckDueCap,
  type RankableCardState,
} from './sessionRank';
import { weightOrDefault } from '@/lib/v2/weights/lookup';
import { costLinePastBudget } from './deckStudy';
import { pickEarlyReviewIds } from './sessionEnd';
import {
  baseNewPerDay,
  normalizePracticePace,
  type NewCardSource,
  type PracticePace,
} from '@/lib/v2/practice/newCardBudget';
import {
  loadTodayNewBudgetContext,
} from '@/lib/v2/practice/todayBudget';
import {
  remainingForSource,
  takeAutomaticSlots,
} from '@/lib/v2/practice/sharedNewBudget';

export const CUSTOM_DECK_NEW_PER_DAY = 10;
export {
  buildRankedSessionQueue,
  workDeckDueCap,
  allowArabicToPortuguese,
  sortIdsByPriorityScore,
  capDueByScore,
  wasRatedToday,
  scoreForCard,
} from './sessionRank';

/** Daily new-card cap from shared pace (21 §4); optional per-user pace. */
export function deckNewCardsPerDay(pace?: PracticePace | unknown): number {
  return baseNewPerDay(normalizePracticePace(pace));
}

/**
 * Key into `v2_user_decks.new_cards_by_day`.
 * Group sessions use `YYYY-MM-DD:groupId` so each group gets its own daily new allowance.
 */
export function newCardsByDayKey(local_date: string, group?: string | null): string {
  const g = group?.trim();
  return g ? `${local_date}:${g}` : local_date;
}

export type CustomDeckSessionCard = {
  item_id: string;
  kind: 'due' | 'new';
  face: CardFacePayload | null;
};

export type CustomDeckSessionEmptyReason = 'no_cards_today' | 'group_empty';

export type CustomDeckSession = {
  deck_id: string;
  deck_kind: 'custom' | 'official' | 'situation';
  title_tl: string;
  title_ar: string;
  local_date: string;
  cards: CustomDeckSessionCard[];
  /** Set when the deck exists but the queue is empty. */
  empty_reason?: CustomDeckSessionEmptyReason;
  /** Group filter used for this session, if any. */
  group?: string;
  /** Resolved group titles when `group` is set (levels / work). */
  group_title_tl?: string;
  group_title_ar?: string;
  /** TODO(P11): finishing ≥10 ratings should count for streak when P11 lands. */
  ratings_for_streak_threshold: 10;
  /** Quiet cost line when deck study is past today's pace budget (21 §6.3). */
  past_budget_line?: string | null;
  /** 21 §6.2.1 early review one-pass session. */
  early_review?: boolean;
  /** Idle / summary: next review label (e.g. بكرة). */
  next_review_label?: string;
  /** Layer A intensive in-session relearn (`20` §2.3b / `25` §3). */
  intensive_session?: boolean;
};

function parseDeckRef(raw: string): {
  kind: 'custom' | 'official';
  id: string;
} | null {
  if (raw.startsWith('custom:')) {
    return { kind: 'custom', id: raw.slice('custom:'.length) };
  }
  if (raw.startsWith('official:')) {
    return { kind: 'official', id: raw.slice('official:'.length) };
  }
  // bare ObjectId from older links
  if (/^[a-f0-9]{24}$/i.test(raw)) {
    return { kind: 'custom', id: raw };
  }
  return null;
}

function docToState(doc: Record<string, unknown>): ItemState {
  const card = (doc.card ?? {}) as Record<string, unknown>;
  return {
    user_id: String(doc.user_id),
    item_id: String(doc.item_id),
    target_lang: String(doc.target_lang ?? 'pt-PT'),
    introducedDay: Number(doc.introducedDay ?? 1),
    usedCorrectlyIn: Array.isArray(doc.usedCorrectlyIn)
      ? (doc.usedCorrectlyIn as string[])
      : [],
    levels: {
      heard: 0,
      understood: 0,
      said: 0,
      used: 0,
    },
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
    lastCardReviewLocalDate:
      typeof doc.lastCardReviewLocalDate === 'string'
        ? doc.lastCardReviewLocalDate
        : null,
    last_sentence_index:
      doc.last_sentence_index === 0 || doc.last_sentence_index === 1
        ? doc.last_sentence_index
        : null,
    card_review_count: Number(doc.card_review_count ?? 0),
    weakToolIds: [],
    opt_in_card: true,
    stage: (doc.stage as ItemState['stage']) ?? undefined,
  };
}

/** Keep item ids that belong to `group` on an official deck's ordered `items` list. */
export function filterItemIdsByDeckGroup(
  item_ids: string[],
  deckItems: Array<{ item_id?: string; group?: string }>,
  group: string,
): string[] {
  const allow = new Set(
    deckItems
      .filter((e) => e?.group === group && e.item_id)
      .map((e) => String(e.item_id)),
  );
  return item_ids.filter((id) => allow.has(id));
}

/**
 * Build a per-deck review queue: due first, then up to 10 new / local day.
 * TODO(P9): ensure these item ids never enter the curriculum daily deck builder.
 */
export async function buildCustomDeckSession(opts: {
  user_id: string;
  deckRef: string;
  local_date: string;
  now?: Date;
  /** When set, only these item ids (intersected with the deck) are queued. */
  itemIds?: string[];
  /** Official/work deck group id (e.g. verbs); narrows the queue without a second SRS. */
  group?: string;
  /** Shared budget remaining for this source (21 §4); overrides pace default. */
  newCap?: number;
  pace?: PracticePace | unknown;
  /** When set, loads shared budget and reserves slots on the ledger. */
  newCardSource?: NewCardSource;
  timeZone?: string;
  /** §6.4 browse: full deck order, no SRS writes in this builder. */
  browseAll?: boolean;
  /** §6.2.1 early review: learned not-due only; no introduce / budget. */
  earlyReview?: boolean;
}): Promise<CustomDeckSession | null> {
  const parsed = parseDeckRef(opts.deckRef);
  if (!parsed) return null;
  if (!mongoConfigured()) return null;
  await connectMongo();

  let title_tl = '';
  let title_ar = '';
  let item_ids: string[] = [];
  let officialDeckItems: Array<{
    item_id?: string;
    group?: string;
    example_tl?: string;
    example_ar?: string;
  }> = [];
  let officialGroups: Array<{
    id: string;
    title_ar?: string;
    title?: Record<string, string>;
  }> = [];
  let officialLadder: string | null = null;
  let officialIntensiveUntil: Date | null = null;
  let officialCodes: import('./sentenceCard').VocabCodes | null = null;
  let officialIsLevels = false;
  /** Levels + work deck share `scene.<concept>` image keys. */
  let officialUsesSceneImages = false;
  let deckTargetLang = 'pt-PT';

  if (parsed.kind === 'custom') {
    const deck = await V2CustomDeckModel().findById(parsed.id).lean();
    if (!deck) return null;
    title_tl = deck.title_tl;
    title_ar = deck.title_ar;
    item_ids = deck.item_ids ?? [];
    deckTargetLang = String(deck.target_lang ?? 'pt-PT');
  } else {
    const deck = await V2OfficialDeckModel().findById(parsed.id).lean();
    if (!deck || deck.status !== 'published') return null;
    title_tl = deck.title_tl;
    title_ar = deck.title_ar;
    item_ids = deck.item_ids ?? [];
    officialDeckItems = Array.isArray(deck.items)
      ? (deck.items as typeof officialDeckItems)
      : [];
    officialGroups = Array.isArray(deck.groups)
      ? (deck.groups as typeof officialGroups)
      : [];
    officialLadder =
      typeof deck.ladder === 'string' ? deck.ladder : null;
    officialIntensiveUntil = deck.intensive_until
      ? new Date(deck.intensive_until as Date)
      : null;
    officialCodes = (deck.codes as import('./sentenceCard').VocabCodes) ?? null;
    officialIsLevels =
      deck.tab === 'levels' || deck.source === 'vocab_levels';
    officialUsesSceneImages =
      officialIsLevels ||
      deck.tab === 'work' ||
      deck.source === 'work_deck';
    deckTargetLang = String(deck.target_lang ?? 'pt-PT');
  }

  const group =
    opts.group && parsed.kind === 'official' ? opts.group.trim() : undefined;

  if (group) {
    item_ids = filterItemIdsByDeckGroup(
      item_ids,
      officialDeckItems,
      group,
    );
  }

  if (opts.itemIds?.length) {
    const allow = new Set(opts.itemIds);
    item_ids = item_ids.filter((id) => allow.has(id));
  }

  let group_title_tl: string | undefined;
  let group_title_ar: string | undefined;
  if (group) {
    const meta = officialGroups.find((g) => g.id === group);
    if (meta) {
      const title = meta.title ?? {};
      group_title_tl =
        (title['pt-PT'] ?? '').trim() ||
        (title.pt ?? '').trim() ||
        (title.en ?? '').trim() ||
        undefined;
      group_title_ar =
        (meta.title_ar ?? '').trim() ||
        (title.ar ?? '').trim() ||
        undefined;
    }
  }

  const sessionBase = {
    deck_id: `${parsed.kind}:${parsed.id}`,
    deck_kind: parsed.kind as 'custom' | 'official',
    title_tl,
    title_ar,
    local_date: opts.local_date,
    group,
    ...(group_title_tl ? { group_title_tl } : {}),
    ...(group_title_ar ? { group_title_ar } : {}),
    ratings_for_streak_threshold: 10 as const,
  };

  if (group && item_ids.length === 0) {
    return {
      ...sessionBase,
      cards: [],
      empty_reason: 'group_empty' as const,
    };
  }

  const states = await V2ItemStateModel()
    .find({ user_id: opts.user_id, item_id: { $in: item_ids } })
    .lean();
  const stateById = new Map(
    states.map((d) => [
      String(d.item_id),
      docToState(d as unknown as Record<string, unknown>),
    ]),
  );

  const now = opts.now ?? new Date();
  const newDayKey = newCardsByDayKey(opts.local_date, group);
  let budgetCap: number | undefined;
  /** Layer A: own daily new limit, not the study-level ledger (25 §2). */
  const layerAOwnNew = opts.newCardSource === 'intensive';
  if (opts.newCardSource && !layerAOwnNew) {
    const ctx = await loadTodayNewBudgetContext({
      userId: opts.user_id,
      local_date: opts.local_date,
      timeZone: opts.timeZone ?? 'UTC',
      now,
    });
    if (opts.newCardSource === 'learner_picked') {
      budgetCap = Number.POSITIVE_INFINITY;
    } else {
      budgetCap = remainingForSource(
        ctx.ledger,
        ctx.effectiveAutomaticCap,
        opts.newCardSource,
      );
    }
  }
  const newCap =
    opts.newCap != null && Number.isFinite(opts.newCap)
      ? Math.max(0, Math.floor(opts.newCap))
      : layerAOwnNew
        ? deckNewCardsPerDay(opts.pace)
        : budgetCap === Number.POSITIVE_INFINITY
          ? item_ids.length
          : budgetCap != null && Number.isFinite(budgetCap)
            ? Math.max(0, Math.floor(budgetCap))
            : deckNewCardsPerDay(opts.pace);
  const userDeck = await V2UserDeckModel()
    .findOne({ user_id: opts.user_id, deck_id: parsed.id })
    .lean();
  const byDay =
    (userDeck?.new_cards_by_day as Record<string, number> | undefined) ?? {};
  const alreadyNew = Number(byDay[newDayKey] ?? 0);

  // Weights for priority score (work / official decks).
  const weightDocs = await V2ItemWeightModel()
    .find({ item_id: { $in: item_ids }, lang: 'pt-PT' })
    .select({ item_id: 1, weight: 1 })
    .lean();
  const weightById = new Map(
    weightDocs.map((d) => [String(d.item_id), Number(d.weight)]),
  );

  const intensive =
    officialLadder === 'intensive' &&
    officialIntensiveUntil != null &&
    officialIntensiveUntil >= now;

  const rankState = new Map<
    string,
    RankableCardState & { mastered?: boolean }
  >();
  for (const id of item_ids) {
    const st = stateById.get(id);
    rankState.set(id, {
      stage: st?.stage,
      consecutiveCorrect: st?.card.consecutiveCorrect,
      dueAt: st?.card.dueAt,
      lastCardReviewLocalDate: st?.lastCardReviewLocalDate,
      weight: weightOrDefault(id, weightById.get(id)),
      mastered:
        st?.card.masteryLevel === 'mastered' && !st.card.knowCheckDueAt,
    });
  }

  let due: string[] = [];
  let newIds: string[] = [];
  let ordered: string[] = [];
  if (opts.browseAll) {
    ordered = [...item_ids];
  } else if (opts.earlyReview) {
    ordered = pickEarlyReviewIds({
      item_ids,
      stateById: new Map(
        [...rankState.entries()].map(([id, st]) => [
          id,
          {
            dueAt: st.dueAt,
            lastCardReviewLocalDate: st.lastCardReviewLocalDate,
            mastered: st.mastered,
            hasProgress: stateById.has(id),
          },
        ]),
      ),
      local_date: opts.local_date,
      now,
    });
    due = [...ordered];
  } else {
    const ranked = buildRankedSessionQueue({
      item_ids,
      stateById: rankState,
      weightById,
      local_date: opts.local_date,
      now,
      alreadyNewToday: alreadyNew,
      newCap,
      dueCap: workDeckDueCap(Boolean(intensive)),
    });
    due = ranked.due;
    newIds = ranked.neu;
    ordered = ranked.ordered;
  }

  // Ensure item state exists for new cards (introduced) without writing SRS ratings here.
  // Early review never introduces or takes budget.
  if (!opts.browseAll && !opts.earlyReview) {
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

    if (newIds.length > 0) {
      // Layer A intensive news never consume the study-level budget (25 §2.1).
      if (opts.newCardSource && opts.newCardSource !== 'intensive') {
        const ctx = await loadTodayNewBudgetContext({
          userId: opts.user_id,
          local_date: opts.local_date,
          timeZone: opts.timeZone ?? 'UTC',
          now,
        });
        await takeAutomaticSlots(
          opts.user_id,
          opts.newCardSource,
          newIds.length,
          {
            local_date: opts.local_date,
            effectiveAutomaticCap: ctx.effectiveAutomaticCap,
          },
        );
      }
      await V2UserDeckModel().updateOne(
        { user_id: opts.user_id, deck_id: parsed.id },
        {
          $setOnInsert: {
            user_id: opts.user_id,
            deck_id: parsed.id,
            deck_kind: parsed.kind,
            added_at: new Date(),
          },
          $inc: { [`new_cards_by_day.${newDayKey}`]: newIds.length },
        },
        { upsert: true },
      );
    }
  }

  const faces = await hydrateCustomFaces(ordered);

  // Overlay deck-authored examples + sentence cards (work deck).
  if (parsed.kind === 'official' && officialDeckItems.length) {
    const { buildSentenceCardFace, workDeckConceptFor } = await import(
      './sentenceCard'
    );
    const { V2CustomItemModel: PoolModel } = await import(
      '@/lib/v2/mongo/models'
    );
    const poolMeta = new Map<
      string,
      { concept_en?: string; target?: string; tl?: string; eg_note?: string }
    >();
    const ugcIds = ordered.filter((id) => id.startsWith('ugc.'));
    if (ugcIds.length) {
      const docs = await PoolModel()
        .find({ id: { $in: ugcIds } })
        .select({ id: 1, concept_en: 1, target: 1, tl: 1, eg_note: 1 })
        .lean();
      for (const d of docs) {
        poolMeta.set(String(d.id), {
          concept_en: d.concept_en as string | undefined,
          target: d.target as string | undefined,
          tl: d.tl as string | undefined,
          eg_note: d.eg_note as string | undefined,
        });
      }
    }

    for (const entry of officialDeckItems as Array<{
      item_id?: string;
      example_tl?: string;
      example_ar?: string;
      eg_note?: string;
      tl?: string;
      target?: 'produce' | 'understand';
      sentences?: import('./importWorkDeck').WorkDeckSentence[];
      conj?: import('./importWorkDeck').WorkDeckConj;
      concept_en?: string;
      meaning?: Record<string, string>;
      pos?: string;
    }>) {
      const id = String(entry.item_id ?? '');
      if (!id || !faces.has(id)) continue;
      const example_tl =
        typeof entry.example_tl === 'string' ? entry.example_tl.trim() : '';
      const example_ar =
        typeof entry.example_ar === 'string' ? entry.example_ar.trim() : '';
      const face = faces.get(id)!;
      if (example_tl) {
        if (!face.example) {
          face.example = example_tl;
          face.hint_tl = face.hint_tl || example_tl;
        }
        if (!face.example_ar && example_ar) {
          face.example_ar = example_ar;
        }
      }
      if (entry.meaning) {
        const { pickMeaning } = await import('./levelsPath');
        const uiMeaning = pickMeaning(entry.meaning, 'ar');
        if (uiMeaning) face.ar = uiMeaning;
      }
      if (Array.isArray(entry.sentences) && entry.sentences.length >= 1) {
        const st = stateById.get(id);
        const meta = poolMeta.get(id);
        const concept = workDeckConceptFor(
          { concept_en: entry.concept_en, tl: entry.tl ?? face.tl },
          meta,
        );
        if (!concept) continue;
        const sentenceMeaning = (
          entry.sentences[0] as { meaning?: Record<string, string> }
        )?.meaning;
        const built = buildSentenceCardFace({
          lemma: entry.tl || meta?.tl || face.lemma || face.tl,
          concept_en: concept,
          sentences: entry.sentences,
          conj: entry.conj,
          last_sentence_index: st?.last_sentence_index,
          target:
            entry.target ??
            (meta?.target as 'produce' | 'understand' | undefined),
          stage: st?.stage ?? 1,
          review_count: st?.card_review_count ?? 0,
          item_id: id,
          image_key_mode: officialUsesSceneImages ? 'scene' : 'concept',
          codes: officialIsLevels ? officialCodes : null,
          uiLang: 'ar',
          sentence_meaning: sentenceMeaning ?? null,
        });
        if (built) {
          if (entry.pos === 'verb' || built.verb_line) {
            face.kind = 'verb';
          }
          face.sentence = {
            index: built.sentence_index,
            tl: built.sentence_tl,
            ar: built.sentence_ar,
            highlight: built.highlight,
            blank: built.blank,
            image_key: built.image_key,
            verb_line: built.verb_line,
            conj_table: built.conj_table,
            tense_table: built.tense_table,
            person: built.person,
            tense: built.tense,
            ...(built.other_sentence
              ? { other_sentence: built.other_sentence }
              : {}),
          };
          face.lemma = built.lemma;
          face.tl = built.sentence_tl;
          face.hint_tl = entry.sentences[built.sentence_index]?.tl;
          const meaningAr = (entry.meaning?.ar ?? '').trim();
          if (meaningAr && !face.ar) face.ar = meaningAr;
          const eg = entry.eg_note || meta?.eg_note || face.context_eg;
          if (eg) face.context_eg = String(eg);
        }
      }
    }
  }

  {
    const { flashcardAudioKey } = await import('@/lib/v2/tts/audioKeys');
    for (const id of ordered) {
      const face = faces.get(id);
      if (!face) continue;
      face.audio_sentence_key = flashcardAudioKey(
        deckTargetLang,
        id,
        'sentence',
      );
      face.audio_word_key = flashcardAudioKey(deckTargetLang, id, 'word');
    }
  }

  // Resolve sentence image keys → ready URLs (work + levels).
  {
    const { readyMap } = await import('@/lib/v2/images/rehydrate');
    const keys: string[] = [];
    for (const face of faces.values()) {
      const k = face.sentence?.image_key;
      if (k && !face.image_url) keys.push(k);
    }
    if (keys.length) {
      const map = await readyMap(keys);
      for (const face of faces.values()) {
        const k = face.sentence?.image_key;
        if (!k || face.image_url) continue;
        const link = map.get(k);
        if (link?.url) face.image_url = link.url;
      }
    }
  }

  const playable = ordered.filter((item_id) => faces.has(item_id));
  const cards = playable.map((item_id) => ({
    item_id,
    kind: opts.browseAll
      ? ('new' as const)
      : opts.earlyReview || due.includes(item_id)
        ? ('due' as const)
        : ('new' as const),
    face: faces.get(item_id)!,
  }));

  let past_budget_line: string | null = null;
  if (
    !opts.earlyReview &&
    opts.newCardSource === 'learner_picked' &&
    cards.some((c) => c.kind === 'new')
  ) {
    const ctx = await loadTodayNewBudgetContext({
      userId: opts.user_id,
      local_date: opts.local_date,
      timeZone: opts.timeZone ?? 'UTC',
      now,
    });
    if (ctx.ledger.used_learner_picked > ctx.effectiveAutomaticCap) {
      past_budget_line = costLinePastBudget({
        extraNewCards: 1,
        avgReviewSeconds: 20,
        expectedReviewsNext7Days: 3,
      });
    }
  }

  const next_review_label = 'بكرة';

  return {
    ...sessionBase,
    cards,
    past_budget_line,
    next_review_label,
    ...(opts.earlyReview ? { early_review: true as const } : {}),
    ...(intensive ? { intensive_session: true as const } : {}),
    ...(cards.length === 0
      ? { empty_reason: 'no_cards_today' as const }
      : {}),
  };
}

/**
 * Per-situation-deck review: due first, then ≤10 new / local day.
 * Independent of the curriculum daily 15.
 */
export async function buildSituationDeckSession(opts: {
  user_id: string;
  deckId: string;
  local_date: string;
  now?: Date;
  currentDay?: number;
  newCap?: number;
  pace?: PracticePace | unknown;
}): Promise<CustomDeckSession | null> {
  if (!opts.deckId.startsWith('day:')) return null;
  const day = Number(opts.deckId.slice(4));
  if (!Number.isFinite(day) || day < 1) return null;
  if (!mongoConfigured()) return null;
  await connectMongo();

  const plan = loadDayPlan().days.find((d) => d.day === day);
  if (!plan) return null;

  const items = await getSituationCardItems(day);
  const item_ids = items.map((i) => i.id);
  if (!item_ids.length) {
    return {
      deck_id: opts.deckId,
      deck_kind: 'situation',
      title_tl: plan.title_tl,
      title_ar: plan.title_ar,
      local_date: opts.local_date,
      cards: [],
      ratings_for_streak_threshold: 10,
    };
  }

  const states = await V2ItemStateModel()
    .find({ user_id: opts.user_id, item_id: { $in: item_ids } })
    .lean();
  const stateById = new Map(
    states.map((d) => [
      String(d.item_id),
      docToState(d as unknown as Record<string, unknown>),
    ]),
  );

  const now = opts.now ?? new Date();
  const due: string[] = [];
  const unseen: string[] = [];
  for (const id of item_ids) {
    const st = stateById.get(id);
    if (!st) {
      unseen.push(id);
      continue;
    }
    if (st.card.masteryLevel === 'mastered' && !st.card.knowCheckDueAt) {
      continue;
    }
    if (st.card.dueAt && new Date(st.card.dueAt) <= now) {
      due.push(id);
    } else if (!st.card.dueAt) {
      due.push(id);
    }
  }

  const userDeck = await V2UserDeckModel()
    .findOne({ user_id: opts.user_id, deck_id: opts.deckId })
    .lean();
  const byDay =
    (userDeck?.new_cards_by_day as Record<string, number> | undefined) ?? {};
  const alreadyNew = Number(byDay[opts.local_date] ?? 0);
  const cap =
    opts.newCap != null && Number.isFinite(opts.newCap)
      ? Math.max(0, Math.floor(opts.newCap))
      : deckNewCardsPerDay(opts.pace);
  const newSlots = Math.max(0, cap - alreadyNew);
  const newIds = unseen.slice(0, newSlots);
  const introducedDay = opts.currentDay ?? day;

  for (const id of newIds) {
    if (stateById.has(id)) continue;
    const blank = createItemState({
      user_id: opts.user_id,
      item_id: id,
      target_lang: 'pt-PT',
      introducedDay,
    });
    await V2ItemStateModel().updateOne(
      { user_id: opts.user_id, item_id: id },
      { $setOnInsert: blank },
      { upsert: true },
    );
  }

  if (newIds.length > 0) {
    await V2UserDeckModel().updateOne(
      { user_id: opts.user_id, deck_id: opts.deckId },
      {
        $setOnInsert: {
          user_id: opts.user_id,
          deck_id: opts.deckId,
          deck_kind: 'situation',
          added_at: new Date(),
        },
        $inc: { [`new_cards_by_day.${opts.local_date}`]: newIds.length },
      },
      { upsert: true },
    );
  }

  const ordered = [...due, ...newIds.filter((id) => !due.includes(id))];
  const faces = await hydrateCardFaces(ordered, 999);
  const playable = ordered.filter((item_id) => faces.has(item_id));

  return {
    deck_id: opts.deckId,
    deck_kind: 'situation',
    title_tl: plan.title_tl,
    title_ar: plan.title_ar,
    local_date: opts.local_date,
    cards: playable.map((item_id) => ({
      item_id,
      kind: due.includes(item_id) ? ('due' as const) : ('new' as const),
      face: faces.get(item_id)!,
    })),
    ratings_for_streak_threshold: 10,
  };
}

/** Hydrate faces for official/custom pool item ids (deck + week sessions). */
export async function hydrateCustomFaces(
  ids: string[],
): Promise<Map<string, CardFacePayload>> {
  const map = new Map<string, CardFacePayload>();
  const customIds = ids.filter(isCustomItemId);
  const officialIds = ids.filter((id) => !isCustomItemId(id));

  if (officialIds.length > 0) {
    const fromLessons = await hydrateCardFaces(officialIds, 999);
    for (const [k, v] of fromLessons) map.set(k, v);
  }

  if (customIds.length > 0) {
    const docs = await V2CustomItemModel()
      .find({ id: { $in: customIds } })
      .lean();
    for (const d of docs) {
      const imageUrl =
        d.image &&
        typeof d.image === 'object' &&
        'url' in d.image &&
        typeof (d.image as { url?: unknown }).url === 'string'
          ? String((d.image as { url: string }).url)
          : undefined;
      map.set(d.id, {
        item_id: d.id,
        kind: d.pos === 'phrase' ? 'phrase' : 'word',
        tl: d.tl,
        ar: d.ar,
        gender: d.gender ?? undefined,
        example: d.example_tl,
        example_ar: d.example_ar || undefined,
        image_url: imageUrl,
        /** Sentence-only hint for "محتاج تلميح؟" (same as curriculum cards). */
        hint_tl: d.example_tl || undefined,
        context_eg: d.eg_note ?? undefined,
      });
    }
  }
  return map;
}

/**
 * Pure helper for tests: pick due then new with a daily new cap.
 * Matches buildCustomDeckSession: existing state with dueAt null → due (uncapped).
 */
export function pickSessionQueue(opts: {
  item_ids: string[];
  states: Map<string, { dueAt: string | null; mastered: boolean }>;
  alreadyNewToday: number;
  now: Date;
  newCap?: number;
}): { due: string[]; neu: string[] } {
  const cap = opts.newCap ?? CUSTOM_DECK_NEW_PER_DAY;
  const due: string[] = [];
  const neu: string[] = [];
  for (const id of opts.item_ids) {
    const st = opts.states.get(id);
    if (!st) {
      neu.push(id);
      continue;
    }
    if (st.mastered) continue;
    if (st.dueAt && new Date(st.dueAt) <= opts.now) due.push(id);
    else if (!st.dueAt) {
      // Seen but never scheduled / post-reset blank — uncapped due path
      due.push(id);
    }
  }
  const slots = Math.max(0, cap - opts.alreadyNewToday);
  return { due, neu: neu.slice(0, slots) };
}

/**
 * Simulate post-reset states: every item gets a blank card (dueAt null).
 * Used by tests to prove a full deck re-enters the uncapped due queue.
 */
export function blankStatesAfterReset(
  item_ids: string[],
): Map<string, { dueAt: string | null; mastered: boolean }> {
  return new Map(
    item_ids.map((id) => [id, { dueAt: null, mastered: false }]),
  );
}
