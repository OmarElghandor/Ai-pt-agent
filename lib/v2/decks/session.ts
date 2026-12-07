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

/** Daily new-card cap for work/official deck sessions (env or custom default). */
export function deckNewCardsPerDay(): number {
  const raw = process.env.WORK_DECK_NEW_PER_DAY?.trim();
  if (raw) {
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) return Math.floor(n);
  }
  return CUSTOM_DECK_NEW_PER_DAY;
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
  /** TODO(P11): finishing ≥10 ratings should count for streak when P11 lands. */
  ratings_for_streak_threshold: 10;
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
  let officialLadder: string | null = null;
  let officialIntensiveUntil: Date | null = null;

  if (parsed.kind === 'custom') {
    const deck = await V2CustomDeckModel().findById(parsed.id).lean();
    if (!deck) return null;
    title_tl = deck.title_tl;
    title_ar = deck.title_ar;
    item_ids = deck.item_ids ?? [];
  } else {
    const deck = await V2OfficialDeckModel().findById(parsed.id).lean();
    if (!deck || deck.status !== 'published') return null;
    title_tl = deck.title_tl;
    title_ar = deck.title_ar;
    item_ids = deck.item_ids ?? [];
    officialDeckItems = Array.isArray(deck.items)
      ? (deck.items as typeof officialDeckItems)
      : [];
    officialLadder =
      typeof deck.ladder === 'string' ? deck.ladder : null;
    officialIntensiveUntil = deck.intensive_until
      ? new Date(deck.intensive_until as Date)
      : null;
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

  const sessionBase = {
    deck_id: `${parsed.kind}:${parsed.id}`,
    deck_kind: parsed.kind as 'custom' | 'official',
    title_tl,
    title_ar,
    local_date: opts.local_date,
    group,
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
  const newCap = deckNewCardsPerDay();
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

  const { due, neu: newIds, ordered } = buildRankedSessionQueue({
    item_ids,
    stateById: rankState,
    weightById,
    local_date: opts.local_date,
    now,
    alreadyNewToday: alreadyNew,
    newCap,
    dueCap: workDeckDueCap(Boolean(intensive)),
  });

  // Ensure item state exists for new cards (introduced) without writing SRS ratings here.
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
      sentences?: import('./importWorkDeck').WorkDeckSentence[];
      conj?: import('./importWorkDeck').WorkDeckConj;
      concept_en?: string;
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
      if (Array.isArray(entry.sentences) && entry.sentences.length >= 2) {
        const st = stateById.get(id);
        const meta = poolMeta.get(id);
        const concept = workDeckConceptFor(
          { concept_en: entry.concept_en, tl: entry.tl ?? face.tl },
          meta,
        );
        if (!concept) continue;
        const built = buildSentenceCardFace({
          lemma: entry.tl || meta?.tl || face.lemma || face.tl,
          concept_en: concept,
          sentences: entry.sentences,
          conj: entry.conj,
          last_sentence_index: st?.last_sentence_index,
          target: (meta?.target as 'produce' | 'understand') ?? undefined,
          stage: st?.stage ?? 1,
          review_count: st?.card_review_count ?? 0,
        });
        if (built) {
          face.sentence = {
            index: built.sentence_index,
            tl: built.sentence_tl,
            ar: built.sentence_ar,
            highlight: built.highlight,
            blank: built.blank,
            image_key: built.image_key,
            verb_line: built.verb_line,
            conj_table: built.conj_table,
            person: built.person,
            tense: built.tense,
            other_sentence: built.other_sentence,
          };
          face.lemma = built.lemma;
          face.tl = built.blank
            ? built.sentence_tl
            : built.sentence_tl;
          face.hint_tl = entry.sentences[built.sentence_index]?.tl;
          const eg = entry.eg_note || meta?.eg_note || face.context_eg;
          if (eg) face.context_eg = String(eg);
        }
      }
    }
  }

  const playable = ordered.filter((item_id) => faces.has(item_id));
  const cards = playable.map((item_id) => ({
    item_id,
    kind: due.includes(item_id) ? ('due' as const) : ('new' as const),
    face: faces.get(item_id)!,
  }));

  return {
    ...sessionBase,
    cards,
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
  const newSlots = Math.max(0, CUSTOM_DECK_NEW_PER_DAY - alreadyNew);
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

async function hydrateCustomFaces(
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
