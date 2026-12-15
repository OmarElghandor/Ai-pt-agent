import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { flashcardItems, isFlashcardItem } from '@/lib/v2/content/flashcards';
import { getPublishedLesson } from '@/lib/v2/content/getPublishedLesson';
import type { Item } from '@/lib/v2/content/items';
import {
  loadConjugationSeed,
  resolveForm,
  type SeedVerb,
} from '@/lib/v2/content/conjugations/resolve';
import { verbClass, type VerbClass } from '@/lib/v2/content/conjugations/regular';
import {
  V2ItemStateModel,
  V2LessonModel,
  V2OfficialDeckModel,
} from '@/lib/v2/mongo/models';
import type { ItemState } from '@/lib/v2/progress';
import { itemProgress } from '@/lib/v2/progress/itemProgress';
import { loadWeakItemIds } from '@/lib/v2/progress/weakItems';
import { itemTargetText } from '@/lib/v2/render/speechTarget';
import {
  loadAllReadyBanks,
  getSituationCardItems,
} from '@/lib/v2/decks/situationBank';
import {
  findCoreItemById,
  type CoreItem,
} from '@/lib/v2/generation/lesson/coreItems';
import { listDaySpecs } from '@/lib/v2/generation/lesson/daySpec';
import { readyMap } from '@/lib/v2/images/rehydrate';

export type PlanDay = {
  day: number;
  title_tl: string;
  title_ar: string;
  situation_eg: string;
  generation?: { situation_tl?: string };
};

export type DeckStatus = 'open' | 'locked' | 'future';

export type SituationDeckSummary = {
  id: string;
  kind: 'situation';
  day: number;
  title_tl: string;
  title_ar: string;
  situation_eg: string;
  situation_tl: string;
  total: number;
  today: number;
  graduated: number;
  /** True when a published lesson or ready bank already has cards. */
  generated: boolean;
  /** Flashcard ids in this deck. The listing intersects these with today's queue. */
  item_ids: string[];
  status: DeckStatus;
};

export type VerbDeckSummary = {
  id: string;
  kind: 'verb';
  lemma: string;
  meaning_ar: string;
  verbClass: VerbClass | 'irregular';
  irregular: boolean;
  graduated: number;
  total: number;
};

export type DeckItemRow = {
  item_id: string;
  tl: string;
  gender?: 'm' | 'f' | 'n';
  type: Item['type'];
  status: 'new' | 'reviewing' | 'weak' | 'graduated';
};

export type DeckDetail = {
  id: string;
  kind: 'situation' | 'verb' | 'weak' | 'custom' | 'official';
  day?: number;
  title_tl: string;
  title_ar: string;
  situation_eg?: string;
  total: number;
  today: number;
  graduated: number;
  items: DeckItemRow[];
  /** Situation deck with no published lesson and no ready bank yet. */
  needs_generate?: boolean;
  /** Custom/official only */
  added?: boolean;
  added_count?: number;
  reportable?: boolean;
  /** Official/work deck group filter applied to this detail, if any. */
  group?: string;
  group_title_ar?: string;
};

export type DecksListing = {
  currentDay: number;
  understood: number;
  said: number;
  graduatedTotal: number;
  weakCount: number;
  situations: SituationDeckSummary[];
  verbs: VerbDeckSummary[];
};

type DayPlanFile = { days: PlanDay[] };

/** Situation-deck titles from day specs (`content/v2/spec/<lang>/day-NN.json`). */
export function loadDayPlan(lang = 'pt-PT'): DayPlanFile {
  return {
    days: listDaySpecs(lang).map((spec) => ({
      day: spec.day,
      title_tl: spec.title.tl,
      title_ar: spec.title.ar,
      situation_eg: spec.situation.eg ?? '',
      generation: {
        situation_tl:
          typeof spec.situation.tl === 'string' ? spec.situation.tl : undefined,
      },
    })),
  };
}

function isWeakItem(
  itemId: string,
  state: ItemState | undefined,
  weakIds: Set<string>,
): boolean {
  return weakIds.has(itemId) || (state?.weakToolIds?.length ?? 0) > 0;
}

function isGraduatedLearned(
  state: ItemState | undefined,
  today: string,
): boolean {
  return itemProgress(state, 'produce', today).learned;
}

function stateStatus(
  itemId: string,
  state: ItemState | undefined,
  weakIds: Set<string>,
  today: string,
): DeckItemRow['status'] {
  if (isGraduatedLearned(state, today)) return 'graduated';
  if (isWeakItem(itemId, state, weakIds)) return 'weak';
  if (!state) return 'new';
  if (state.card.interval > 0 || state.card.dueAt) return 'reviewing';
  return 'new';
}

function docToLightState(doc: Record<string, unknown>): ItemState {
  const card = (doc.card ?? {}) as Record<string, unknown>;
  const levels = (doc.levels ?? {}) as Record<string, number>;
  return {
    user_id: String(doc.user_id ?? ''),
    item_id: String(doc.item_id),
    target_lang: String(doc.target_lang ?? 'pt-PT'),
    introducedDay: Number(doc.introducedDay ?? 1),
    usedCorrectlyIn: Array.isArray(doc.usedCorrectlyIn)
      ? (doc.usedCorrectlyIn as string[])
      : [],
    levels: {
      heard: levels.heard ?? 0,
      understood: levels.understood ?? 0,
      said: levels.said ?? 0,
      used: levels.used ?? 0,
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
      knowCheckDueAt: null,
    },
    lastImplicitReviewLocalDate: null,
    weakToolIds: Array.isArray(doc.weakToolIds)
      ? (doc.weakToolIds as string[])
      : [],
    stage: ([1, 2, 3, 4].includes(Number(doc.stage))
      ? Number(doc.stage)
      : 1) as ItemState['stage'],
    stage_at: (doc.stage_at as string | null) ?? null,
  };
}

/**
 * Load flashcard items for practice from lessons with day ≤ currentDay.
 * Any status counts (draft / reviewed / published): per day, the newest
 * published version wins, otherwise the newest version of any status.
 */
export async function loadPublishedFlashcardsThrough(
  currentDay: number,
  targetLang = 'pt-PT',
): Promise<{ byDay: Map<number, Item[]>; byId: Map<string, Item> }> {
  const byDay = new Map<number, Item[]>();
  const byId = new Map<string, Item>();
  if (!mongoConfigured()) return { byDay, byId };
  await connectMongo();
  const all = await V2LessonModel()
    .find({
      target_lang: targetLang,
      day: { $lte: currentDay },
    })
    .sort({ day: 1, version: -1 })
    .lean();

  // Published first per day, then newest of any status.
  const docs = [...all].sort((a, b) => {
    if (a.day !== b.day) return a.day - b.day;
    const ap = a.status === 'published' ? 0 : 1;
    const bp = b.status === 'published' ? 0 : 1;
    if (ap !== bp) return ap - bp;
    return Number(b.version) - Number(a.version);
  });

  const seen = new Set<number>();
  for (const doc of docs) {
    if (seen.has(doc.day)) continue;
    seen.add(doc.day);
    const items = flashcardItems(
      ((doc.data as { items?: Item[] })?.items ?? []) as Item[],
    );
    byDay.set(doc.day, items);
    for (const item of items) byId.set(item.id, item);
  }
  return { byDay, byId };
}

/**
 * All situation flashcard banks for listing/detail: every published day
 * plus ready standalone banks where no published pack exists. No day gate.
 */
export async function loadSituationFlashcardsAll(
  targetLang = 'pt-PT',
): Promise<{ byDay: Map<number, Item[]>; byId: Map<string, Item> }> {
  const byDay = new Map<number, Item[]>();
  const byId = new Map<string, Item>();
  if (!mongoConfigured()) return { byDay, byId };
  await connectMongo();
  const docs = await V2LessonModel()
    .find({
      target_lang: targetLang,
      status: 'published',
    })
    .sort({ day: 1, version: -1 })
    .lean();

  const seen = new Set<number>();
  for (const doc of docs) {
    if (seen.has(doc.day)) continue;
    seen.add(doc.day);
    const items = flashcardItems(
      ((doc.data as { items?: Item[] })?.items ?? []) as Item[],
    );
    byDay.set(doc.day, items);
    for (const item of items) byId.set(item.id, item);
  }

  const banks = await loadAllReadyBanks(targetLang);
  for (const [day, items] of banks) {
    if (byDay.has(day)) continue;
    byDay.set(day, items);
    for (const item of items) byId.set(item.id, item);
  }
  return { byDay, byId };
}

export async function buildDecksListing(opts: {
  user_id: string;
  currentDay: number;
}): Promise<DecksListing> {
  const plan = loadDayPlan();
  const { byDay, byId } = await loadSituationFlashcardsAll();

  let states: ItemState[] = [];
  if (mongoConfigured()) {
    await connectMongo();
    const docs = await V2ItemStateModel()
      .find({ user_id: opts.user_id })
      .lean();
    states = docs.map((d) =>
      docToLightState(d as unknown as Record<string, unknown>),
    );
  }
  const stateById = new Map(states.map((s) => [s.item_id, s]));
  const weakIds = await loadWeakItemIds(opts.user_id);

  const todayLocal = new Date().toISOString().slice(0, 10);
  let understood = 0;
  let said = 0;
  let graduatedTotal = 0;
  let weakCount = 0;
  for (const item of byId.values()) {
    const s = stateById.get(item.id);
    if (!s) continue;
    understood += s.levels.understood > 0 ? 1 : 0;
    said += s.levels.said > 0 ? 1 : 0;
    if (isGraduatedLearned(s, todayLocal)) graduatedTotal += 1;
    if (isWeakItem(item.id, s, weakIds)) weakCount += 1;
  }

  const situations: SituationDeckSummary[] = plan.days.map((d) => {
    const items = byDay.get(d.day) ?? [];
    const graduated = items.filter((i) =>
      isGraduatedLearned(stateById.get(i.id), todayLocal),
    ).length;
    const today = items.filter((i) => {
      const st = stateById.get(i.id);
      if (!st) return d.day === opts.currentDay;
      if (isGraduatedLearned(st, todayLocal)) return false;
      return true;
    }).length;

    return {
      id: `day:${d.day}`,
      kind: 'situation' as const,
      day: d.day,
      title_tl: d.title_tl,
      title_ar: d.title_ar,
      situation_eg: d.situation_eg,
      situation_tl: d.generation?.situation_tl ?? d.title_tl,
      total: items.length,
      today: Math.min(today, items.length),
      graduated,
      generated: items.length > 0,
      item_ids: items.map((i) => i.id),
      status: 'open' as const,
    };
  });

  // Day 1 → N.
  situations.sort((a, b) => a.day - b.day);

  const seed = loadConjugationSeed();
  const verbs: VerbDeckSummary[] = seed.verbs
    .filter((v) => v.verified && stateById.has(`verb.${v.lemma}`))
    .map((v) => verbSummary(v, byId, stateById, todayLocal));

  return {
    currentDay: opts.currentDay,
    understood,
    said,
    graduatedTotal,
    weakCount,
    situations,
    verbs,
  };
}

function verbSummary(
  v: SeedVerb,
  byId: Map<string, Item>,
  stateById: Map<string, ItemState>,
  todayLocal: string,
): VerbDeckSummary {
  const itemId = `verb.${v.lemma}`;
  const item = byId.get(itemId);
  const endingClass = verbClass(v.lemma);
  const irregular =
    v.class === 'irregular' ||
    resolveForm(`verb.${v.lemma}:pres:eu`)?.irregular === true;
  const state = stateById.get(itemId);
  return {
    id: `verb:${v.lemma}`,
    kind: 'verb',
    lemma: v.lemma,
    meaning_ar:
      item && 'ar' in item && typeof item.ar === 'string'
        ? item.ar
        : v.meaning_ar,
    verbClass: endingClass ?? 'irregular',
    irregular,
    graduated: isGraduatedLearned(state, todayLocal) ? 1 : 0,
    total: 1,
  };
}

export async function getDeckDetail(opts: {
  user_id: string;
  deckId: string;
  currentDay: number;
}): Promise<DeckDetail | null> {
  const { byDay, byId } = await loadSituationFlashcardsAll();
  let states: ItemState[] = [];
  if (mongoConfigured()) {
    await connectMongo();
    const docs = await V2ItemStateModel()
      .find({ user_id: opts.user_id })
      .lean();
    states = docs.map((d) =>
      docToLightState(d as unknown as Record<string, unknown>),
    );
  }
  const stateById = new Map(states.map((s) => [s.item_id, s]));
  const weakIds = await loadWeakItemIds(opts.user_id);
  const todayLocal = new Date().toISOString().slice(0, 10);

  if (opts.deckId === 'weak') {
    const weakItems = [...byId.values()].filter((i) =>
      isWeakItem(i.id, stateById.get(i.id), weakIds),
    );
    return {
      id: 'weak',
      kind: 'weak',
      title_tl: 'اللي بتغلط فيه',
      title_ar: 'اللي بتغلط فيه',
      total: weakItems.length,
      today: weakItems.length,
      graduated: 0,
      items: weakItems.map((i) =>
        rowFromItem(i, stateById.get(i.id), weakIds, todayLocal),
      ),
    };
  }

  if (opts.deckId.startsWith('day:')) {
    const day = Number(opts.deckId.slice(4));
    if (!Number.isFinite(day)) return null;
    const plan = loadDayPlan().days.find((d) => d.day === day);
    if (!plan) return null;
    const items = byDay.get(day) ?? (await getSituationCardItems(day));
    // Title extras from the pack are optional — some published drafts fail pack parse.
    let publishedSituation: { tl?: string; eg?: string } | undefined;
    try {
      const published = await getPublishedLesson(day);
      publishedSituation = published?.pack.lesson.situation;
    } catch {
      publishedSituation = undefined;
    }
    const graduated = items.filter((i) =>
      isGraduatedLearned(stateById.get(i.id), todayLocal),
    ).length;
    return {
      id: opts.deckId,
      kind: 'situation',
      day,
      title_tl:
        plan.title_tl ??
        publishedSituation?.tl ??
        `Dia ${day}`,
      title_ar: plan.title_ar ?? '',
      situation_eg: plan.situation_eg ?? publishedSituation?.eg,
      total: items.length,
      today: items.filter(
        (i) => !isGraduatedLearned(stateById.get(i.id), todayLocal),
      ).length,
      graduated,
      items: items.map((i) =>
        rowFromItem(i, stateById.get(i.id), weakIds, todayLocal),
      ),
      needs_generate: items.length === 0,
    };
  }

  if (opts.deckId.startsWith('verb:')) {
    const lemma = opts.deckId.slice(5);
    const itemId = `verb.${lemma}`;
    const item = byId.get(itemId);
    const seed = loadConjugationSeed().verbs.find((v) => v.lemma === lemma);
    if (!item && !seed) return null;
    const tl = (item ? itemTargetText(item) : null) ?? lemma;
    const ar = item && 'ar' in item ? item.ar : (seed?.meaning_ar ?? '');
    const fakeItem: Item =
      item ??
      ({
        type: 'word',
        id: itemId,
        tl,
        ar,
        lemma,
      } as Item);
    const state = stateById.get(itemId);
    const learned = isGraduatedLearned(state, todayLocal);
    return {
      id: opts.deckId,
      kind: 'verb',
      title_tl: tl.toUpperCase(),
      // Listing shows the meaning. Detail rows and this title do not.
      title_ar: '',
      total: 1,
      today: learned ? 0 : 1,
      graduated: learned ? 1 : 0,
      items: [rowFromItem(fakeItem, state, weakIds, todayLocal)],
    };
  }

  // custom: / official: handled in lib/v2/decks/detail.ts via getAnyDeckDetail
  return null;
}

function rowFromItem(
  item: Item,
  state: ItemState | undefined,
  weakIds: Set<string>,
  todayLocal: string,
): DeckItemRow {
  return {
    item_id: item.id,
    tl: itemTargetText(item) ?? item.id,
    gender: item.type === 'word' ? item.gender : undefined,
    type: item.type,
    status: stateStatus(item.id, state, weakIds, todayLocal),
  };
}

export type CardFacePayload = {
  /** Work-deck sentence card overlay (20 §2.2b). */
  sentence?: {
    index: number;
    tl: string;
    ar: string;
    highlight: string;
    blank: boolean;
    image_key: string;
    verb_line?: string | null;
    conj_table?: {
      presente: { eu?: string; nós?: string; ele?: string };
      perfeito: { eu?: string; nós?: string; ele?: string };
    } | null;
    /** Levels: verified table for the used tense (21 §7). */
    tense_table?: Array<{ person: string; tl: string; used: boolean }> | null;
    person?: string;
    tense?: string;
    /** Other sentence for «مثال تاني». */
    other_sentence?: { tl: string; ar: string; highlight: string };
  };
  item_id: string;
  /** Stable TTS cache keys (21 §8.4). */
  audio_sentence_key?: string;
  audio_word_key?: string;
  kind: 'word' | 'phrase' | 'verb';
  tl: string;
  ar: string;
  /** @deprecated Retired — optional legacy field; not shown on cards. */
  say?: string;
  gender?: 'm' | 'f' | 'n';
  plural?: string;
  example?: string;
  /** Simple MSA translation of `example` (custom decks). */
  example_ar?: string;
  /** Ready custom/lesson image URL for the card back. */
  image_url?: string;
  hint_tl?: string;
  context_eg?: string;
  role?: 'said' | 'heard';
  variation_tl?: string;
  replies_to_tl?: string;
  lemma?: string;
  verbClass?: VerbClass | 'irregular';
  conjugation?: {
    person: string;
    label_tl: string;
    label_ar: string;
    tl: string;
    stem: string;
    ending: string;
    irregular: boolean;
  }[];
};

/** A hint is a Portuguese sentence, never the bare headword and never Arabic. */
function hintSentence(example: string | undefined, head: string): string | undefined {
  const text = example?.trim();
  if (!text) return undefined;
  if (text.localeCompare(head, undefined, { sensitivity: 'accent' }) === 0) {
    return undefined;
  }
  return text;
}

/**
 * Resolve a display example / hint sentence from the item bank.
 * `example` may be a raw TL string or an item id; patterns use `examples[]` refs.
 */
function resolveExampleTl(
  item: Item,
  head: string,
  itemsById?: Map<string, Item>,
): string | undefined {
  const raw =
    'example' in item && typeof item.example === 'string'
      ? item.example.trim()
      : '';
  if (raw && itemsById?.has(raw)) {
    const resolved = itemTargetText(itemsById.get(raw)!) ?? undefined;
    return hintSentence(resolved, head);
  }
  if (raw) return hintSentence(raw, head);

  const refs =
    'examples' in item && Array.isArray(item.examples)
      ? (item.examples as string[])
      : [];
  const first = refs[0];
  if (first && itemsById?.has(first)) {
    const resolved = itemTargetText(itemsById.get(first)!) ?? undefined;
    return hintSentence(resolved, head);
  }
  return undefined;
}

/** MSA for the example: inline example_ar, else ar of a resolved example id. */
function resolveExampleAr(
  item: Item,
  itemsById?: Map<string, Item>,
): string | undefined {
  const inline =
    'example_ar' in item && typeof (item as { example_ar?: unknown }).example_ar === 'string'
      ? String((item as { example_ar: string }).example_ar).trim()
      : '';
  if (inline) return inline;

  const raw =
    'example' in item && typeof item.example === 'string'
      ? item.example.trim()
      : '';
  if (raw && itemsById?.has(raw)) {
    const ref = itemsById.get(raw)!;
    if ('ar' in ref && typeof ref.ar === 'string' && ref.ar.trim()) {
      return ref.ar.trim();
    }
  }

  const refs =
    'examples' in item && Array.isArray(item.examples)
      ? (item.examples as string[])
      : [];
  const first = refs[0];
  if (first && itemsById?.has(first)) {
    const ref = itemsById.get(first)!;
    if ('ar' in ref && typeof ref.ar === 'string' && ref.ar.trim()) {
      return ref.ar.trim();
    }
  }
  return undefined;
}

function wordPlural(item: Extract<Item, { type: 'word' }>): string | undefined {
  const withTl = item as Extract<Item, { type: 'word' }> & {
    plural_tl?: string;
  };
  const value = withTl.plural_tl?.trim() || item.plural?.trim();
  return value || undefined;
}

function phraseReplyTl(
  item: Extract<Item, { type: 'phrase' }>,
  itemsById?: Map<string, Item>,
): string | undefined {
  if (!itemsById) return undefined;
  if (item.replies_to) {
    const other = itemsById.get(item.replies_to);
    if (other && 'tl' in other && typeof other.tl === 'string') return other.tl;
  }
  for (const other of itemsById.values()) {
    if (other.type !== 'phrase') continue;
    if (other.replies_to === item.id && other.tl) return other.tl;
  }
  return undefined;
}

const PERSON_ROWS: { person: 'eu' | 'tu' | 'ele' | 'nos' | 'eles'; label_tl: string; label_ar: string }[] =
  [
    { person: 'eu', label_tl: 'eu', label_ar: 'أنا' },
    { person: 'tu', label_tl: 'tu', label_ar: 'أنت' },
    { person: 'ele', label_tl: 'ele / ela / você', label_ar: 'هو / هي / حضرتك' },
    { person: 'nos', label_tl: 'nós', label_ar: 'نحن' },
    { person: 'eles', label_tl: 'eles / elas / vocês', label_ar: 'هم / هن / أنتم' },
  ];

/** Denormalized lesson/custom image URL, or an absolute media.image fallback. */
export function itemImageUrl(item: Item): string | undefined {
  const any = item as {
    image?: { url?: string };
    media?: { image?: string };
  };
  const fromLink = any.image?.url?.trim();
  if (fromLink) return fromLink;
  const media = any.media?.image?.trim();
  if (
    media &&
    (media.startsWith('http://') ||
      media.startsWith('https://') ||
      media.startsWith('/'))
  ) {
    return media;
  }
  return undefined;
}

/** Candidate v2_images keys for a lesson item (same order as rehydrateLessonImages). */
function itemImageKeys(item: Item): string[] {
  const any = item as {
    id: string;
    image?: { key?: string };
    media?: { image?: string };
  };
  const keys: string[] = [];
  if (any.image?.key) keys.push(any.image.key);
  const media = any.media?.image?.trim();
  if (
    media &&
    !media.startsWith('http://') &&
    !media.startsWith('https://') &&
    !media.startsWith('/')
  ) {
    keys.push(media);
  }
  keys.push(any.id);
  return keys;
}

export function cardFaceFromItem(
  item: Item,
  itemsById?: Map<string, Item>,
): CardFacePayload | null {
  if (!isFlashcardItem(item) && !item.id.startsWith('verb.')) {
    if (item.type !== 'word' && item.type !== 'phrase') return null;
  }

  const image_url = itemImageUrl(item);

  if (item.id.startsWith('verb.') && !item.id.includes(':')) {
    const lemma =
      ('lemma' in item && item.lemma) || item.id.slice('verb.'.length);
    const cls = verbClass(lemma) ?? 'irregular';
    const conjugation = PERSON_ROWS.map((row) => {
      const form = resolveForm(`verb.${lemma}:pres:${row.person}`);
      return {
        person: row.person,
        label_tl: row.label_tl,
        label_ar: row.label_ar,
        tl: form?.tl ?? '—',
        stem: form?.stem ?? '',
        ending: form?.ending ?? form?.tl ?? '',
        irregular: form?.irregular ?? false,
      };
    });
    const exampleTl = resolveExampleTl(item, lemma, itemsById);
    const exampleAr = resolveExampleAr(item, itemsById);
    return {
      item_id: item.id,
      kind: 'verb',
      tl: itemTargetText(item) ?? lemma,
      ar: 'ar' in item && typeof item.ar === 'string' ? item.ar : '',
      say: 'say' in item ? item.say : undefined,
      example: exampleTl,
      example_ar: exampleAr,
      hint_tl: exampleTl,
      image_url,
      lemma,
      verbClass: cls,
      conjugation,
    };
  }

  if (item.type === 'word') {
    const exampleTl = resolveExampleTl(item, item.tl, itemsById);
    const exampleAr = resolveExampleAr(item, itemsById);
    return {
      item_id: item.id,
      kind: 'word',
      tl: item.tl,
      ar: item.ar,
      say: item.say,
      gender: item.gender,
      plural: wordPlural(item),
      example: exampleTl,
      example_ar: exampleAr,
      hint_tl: exampleTl,
      image_url,
    };
  }

  if (item.type === 'phrase') {
    const reply = phraseReplyTl(item, itemsById);
    const exampleTl = resolveExampleTl(item, item.tl, itemsById);
    const exampleAr = resolveExampleAr(item, itemsById);
    return {
      item_id: item.id,
      kind: 'phrase',
      tl: item.tl,
      ar: item.ar,
      say: item.say,
      context_eg: item.context_eg,
      role: item.role === 'heard' ? 'heard' : 'said',
      variation_tl: item.tl_f,
      replies_to_tl: reply,
      image_url,
      ...(exampleTl
        ? {
            example: exampleTl,
            example_ar: exampleAr,
            hint_tl: exampleTl,
          }
        : {}),
    };
  }

  return null;
}

async function fillFacesFromAnyLesson(
  byId: Map<string, Item>,
  itemIds: string[],
) {
  const missing = itemIds.filter((id) => !byId.has(id));
  if (!missing.length || !mongoConfigured()) return;
  await connectMongo();
  const docs = await V2LessonModel()
    .find({ status: 'published', 'data.items.id': { $in: missing } })
    .sort({ version: -1 })
    .lean();
  for (const doc of docs) {
    const items = flashcardItems(
      ((doc.data as { items?: Item[] })?.items ?? []) as Item[],
    );
    for (const item of items) {
      if (!byId.has(item.id)) byId.set(item.id, item);
    }
  }
  const stillMissing = itemIds.filter((id) => !byId.has(id));
  if (!stillMissing.length) return;
  const banks = await loadAllReadyBanks();
  for (const items of banks.values()) {
    for (const item of items) {
      if (!byId.has(item.id)) byId.set(item.id, item);
    }
  }
}

function genderFromArticleTl(tl: string): 'm' | 'f' | 'n' {
  const head = tl.trim().toLowerCase().split(/\s+/)[0] ?? '';
  if (head === 'a' || head === 'as') return 'f';
  if (head === 'o' || head === 'os') return 'm';
  return 'n';
}

/** Minimal Item from approved core-items when no lesson/bank row exists yet. */
export function itemFromCoreItem(core: CoreItem): Item | null {
  if (core.kind === 'verb' || core.id.startsWith('verb.')) {
    const lemma =
      core.id.startsWith('verb.') && !core.id.includes(':')
        ? core.id.slice('verb.'.length)
        : core.tl.trim().split(/\s+/)[0] ?? core.tl;
    return {
      type: 'word',
      id: core.id.startsWith('verb.') ? core.id : `verb.${lemma}`,
      tl: core.tl,
      lemma,
      ar: core.eg,
    } as Item;
  }
  if (core.kind === 'word') {
    const row: Extract<Item, { type: 'word' }> = {
      type: 'word',
      id: core.id,
      tl: core.tl,
      gender: genderFromArticleTl(core.tl),
      ar: core.eg,
    };
    if (typeof core.plural_tl === 'string' && core.plural_tl.trim()) {
      return { ...row, plural_tl: core.plural_tl } as Item;
    }
    return row;
  }
  if (core.kind === 'phrase') {
    const token =
      core.tl.replace(/[…!.?]+$/g, '').trim().split(/\s+/)[0] ?? core.tl;
    return {
      type: 'phrase',
      id: core.id,
      tl: core.tl,
      tl_f: core.tl_f,
      ar: core.eg,
      context_eg: core.context_eg?.trim() || core.eg,
      cloze: token,
      role: core.role === 'heard' ? 'heard' : 'said',
      replies_to: core.replies_to,
    } as Item;
  }
  return null;
}

function fillFacesFromCoreItems(
  byId: Map<string, Item>,
  itemIds: string[],
) {
  for (const id of itemIds) {
    if (byId.has(id)) continue;
    const core = findCoreItemById(id);
    if (!core) continue;
    const item = itemFromCoreItem(core);
    if (item) byId.set(id, item);
  }
}

export async function hydrateCardFaces(
  itemIds: string[],
  currentDay: number,
): Promise<Map<string, CardFacePayload>> {
  const { byId } = await loadSituationFlashcardsAll();
  // currentDay kept for call-site compatibility (daily queue still passes it).
  void currentDay;
  await fillFacesFromAnyLesson(byId, itemIds);
  // Also pull verb lemmas from seed even if not in a lesson pack yet
  const seed = loadConjugationSeed();
  for (const v of seed.verbs) {
    const id = `verb.${v.lemma}`;
    if (!byId.has(id)) {
      byId.set(id, {
        type: 'word',
        id,
        tl: v.lemma,
        lemma: v.lemma,
        ar: v.meaning_ar,
      } as Item);
    }
  }
  fillFacesFromCoreItems(byId, itemIds);

  const out = new Map<string, CardFacePayload>();
  for (const id of itemIds) {
    const item = byId.get(id);
    if (!item) continue;
    const face = cardFaceFromItem(item, byId);
    if (face) out.set(id, face);
  }

  // Packs that never got denormalized still have ready rows in v2_images.
  await fillMissingFaceImages(out, byId);
  // Work / official decks keep authored example_tl on their item list (20).
  await fillMissingExamplesFromOfficialDecks(out);

  return out;
}

/**
 * When a core/lesson verb has no example, reuse the sentence authored on an
 * official deck row that points at the same item id (e.g. work deck).
 */
export async function fillMissingExamplesFromOfficialDecks(
  faces: Map<string, CardFacePayload>,
): Promise<void> {
  if (!mongoConfigured()) return;
  const needing = [...faces.entries()]
    .filter(([, face]) => !face.example?.trim())
    .map(([id]) => id);
  if (!needing.length) return;

  await connectMongo();
  const docs = await V2OfficialDeckModel()
    .find({
      status: 'published',
      'items.item_id': { $in: needing },
    })
    .select({ items: 1 })
    .lean();

  const byItem = new Map<string, { example_tl: string; example_ar?: string }>();
  for (const doc of docs) {
    for (const entry of doc.items ?? []) {
      const id = String(
        (entry as { item_id?: string }).item_id ?? '',
      );
      if (!id || byItem.has(id)) continue;
      const example_tl =
        typeof (entry as { example_tl?: unknown }).example_tl === 'string'
          ? String((entry as { example_tl: string }).example_tl).trim()
          : '';
      if (!example_tl) continue;
      const example_ar =
        typeof (entry as { example_ar?: unknown }).example_ar === 'string'
          ? String((entry as { example_ar: string }).example_ar).trim()
          : '';
      byItem.set(id, {
        example_tl,
        example_ar: example_ar || undefined,
      });
    }
  }

  for (const id of needing) {
    const ex = byItem.get(id);
    const face = faces.get(id);
    if (!ex || !face) continue;
    faces.set(id, {
      ...face,
      example: ex.example_tl,
      example_ar: face.example_ar || ex.example_ar,
      hint_tl: face.hint_tl || ex.example_tl,
    });
  }
}

/**
 * For faces still missing image_url, look up ready/flagged v2_images by
 * image.key → media.image → item.id (same candidate order as lesson rehydrate).
 */
async function fillMissingFaceImages(
  faces: Map<string, CardFacePayload>,
  byId: Map<string, Item>,
): Promise<void> {
  if (!mongoConfigured()) return;
  const needing: { id: string; keys: string[] }[] = [];
  for (const [id, face] of faces) {
    if (face.image_url) continue;
    const item = byId.get(id);
    if (!item) continue;
    needing.push({ id, keys: itemImageKeys(item) });
  }
  if (!needing.length) return;

  const map = await readyMap(needing.flatMap((n) => n.keys));
  if (!map.size) return;

  for (const { id, keys } of needing) {
    const face = faces.get(id);
    if (!face || face.image_url) continue;
    for (const k of keys) {
      const link = map.get(k);
      if (link?.url) {
        faces.set(id, { ...face, image_url: link.url });
        break;
      }
    }
  }
}
