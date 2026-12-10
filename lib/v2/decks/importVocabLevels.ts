/**
 * Import pt-PT.vocab-groups.{A1,A2,B1}.json into small official decks (21 L1 rev. 2).
 *
 * Topics → decks (~10 items). One official deck per small deck (`key` = deck id).
 * Exact core match on tl without bracket only. Near matches reported, never merged.
 * Matched items keep core authored values; sentence stays on the deck list.
 * Conjugation mismatches are flagged, never auto-corrected.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import type { Item, Person, Tense } from '@/lib/v2/content/items';
import {
  loadConjugationSeed,
  resolveForm,
  type SeedFile,
} from '@/lib/v2/content/conjugations/resolve';
import { transliteratePtToSay } from '@/lib/v2/content/translit';
import {
  V2CustomItemModel,
  V2OfficialDeckModel,
} from '@/lib/v2/mongo/models';
import { findExactOfficialItemId, findNearMatches } from './importWorkDeck';
import { loadOfficialItemMap } from './items';
import {
  customItemId,
  normaliseLemma,
  type CustomItemPos,
} from './keys';
import {
  englishBaseFromSource,
  type TransferKind,
} from '@/lib/v2/englishBase';
import { sceneImageKey } from './sentenceCard';
import type { CustomItemFields } from './types';

export const LEVELS_TAB = 'levels';

/** Retired mega-deck keys from 21 rev. 1 — unpublished on re-import. */
export const LEGACY_VOCAB_MEGA_KEYS = [
  'vocab-a1',
  'vocab-a2',
  'vocab-b1',
] as const;

/** @deprecated Use LEGACY_VOCAB_MEGA_KEYS; kept for callers that still filter old keys. */
export const VOCAB_LEVEL_KEYS = LEGACY_VOCAB_MEGA_KEYS;
export type VocabLevelKey = (typeof LEGACY_VOCAB_MEGA_KEYS)[number];
export type VocabLevel = 'A1' | 'A2' | 'B1';

export const VOCAB_DECK_META: Record<
  VocabLevel,
  { file: string; title_tl: string; title_ar: string }
> = {
  A1: {
    file: 'pt-PT.vocab-groups.A1.json',
    title_tl: 'A1',
    title_ar: 'A1 · البداية',
  },
  A2: {
    file: 'pt-PT.vocab-groups.A2.json',
    title_tl: 'A2',
    title_ar: 'A2 · الحياة في البرتغال',
  },
  B1: {
    file: 'pt-PT.vocab-groups.B1.json',
    title_tl: 'B1',
    title_ar: 'B1 · الكلام بثقة',
  },
};

export type LangMap = Record<string, string>;

export type VocabExample = {
  tl: string;
  highlight: string;
  grammar: { tense: string; person: string } | null;
  meaning: LangMap;
  image?: { scene?: string; key?: string };
};

export type VocabJsonItem = {
  id: string;
  /** Small deck id this item belongs to (e.g. a1.g01.d1). */
  deck: string;
  concept?: string;
  transfer?: TransferKind;
  pivot?: { lang: string; word: string; sentence: string };
  tl: string;
  pos: string;
  /** File may use m, f, n, or m/f (both). */
  gender?: string | null;
  priority: 'essential' | 'useful' | 'situational';
  target: 'produce' | 'understand';
  meaning: LangMap;
  example: VocabExample;
};

export type VocabJsonDeck = {
  id: string;
  order: number;
  title: LangMap;
  item_count?: number;
  item_ids: string[];
};

export type VocabJsonGroup = {
  id: string;
  order: number;
  slug: string;
  title: LangMap;
  decks: VocabJsonDeck[];
  items: VocabJsonItem[];
  item_count?: number;
  mix?: unknown;
};

export type VocabGroupsJson = {
  schema?: string;
  target_lang: string;
  level: VocabLevel | string;
  meaning_langs?: string[];
  codes?: unknown;
  image?: unknown;
  groups: VocabJsonGroup[];
};

export type VocabDeckSentence = {
  tl: string;
  ar: string;
  highlight: string;
  meaning?: LangMap;
  grammar?: { tense: string; person: string } | null;
  image?: { scene?: string; key?: string };
  person?: string;
  tense?: string;
};

export type VocabDeckListEntry = {
  item_id: string;
  /** Topic id (grouping). */
  group: string;
  group_order: number;
  concept: string;
  concept_en: string;
  transfer?: TransferKind;
  pivot?: { lang: 'en'; word: string; sentence: string };
  tl: string;
  pos: string;
  example_tl?: string;
  example_ar?: string;
  meaning?: LangMap;
  sentences?: VocabDeckSentence[];
  file_id?: string;
};

export type ConjugationFlag = {
  file_id: string;
  tl: string;
  highlight: string;
  expected: string | null;
  tense: string;
  person: string;
  reason: 'mismatch' | 'unknown_verb' | 'unknown_form';
};

export type ExactMatch = {
  file_id: string;
  tl: string;
  tl_match: string;
  item_id: string;
};

export type NearMatchRow = {
  file_id: string;
  tl: string;
  pos: CustomItemPos;
  reason: string;
  candidate_id: string;
  candidate_tl: string;
};

export type VocabImportReport = {
  level: string;
  exact_matches: ExactMatch[];
  near_matches: NearMatchRow[];
  conjugation_flags: ConjugationFlag[];
  pool_created: number;
  pool_updated: number;
  topic_count: number;
  deck_count: number;
  item_count: number;
  /** Alias for topic_count (older callers). */
  group_count: number;
};

export type ImportVocabSmallDeckResult = {
  deck_id: string;
  key: string;
  title_tl: string;
  title_ar: string;
  topic_id: string;
  item_count: number;
  items: VocabDeckListEntry[];
};

export type ImportVocabLevelResult = {
  target_lang: string;
  level: string;
  tab: string;
  status: 'published';
  topic_count: number;
  deck_count: number;
  item_count: number;
  /** Alias for topic_count. */
  group_count: number;
  /** First small deck id (convenience); prefer `decks`. */
  deck_id: string;
  key: string;
  title_tl: string;
  title_ar: string;
  report: VocabImportReport;
  decks: ImportVocabSmallDeckResult[];
  /** All deck-list entries across small decks. */
  items: VocabDeckListEntry[];
};

export type MemoryOfficialDeck = {
  id: string;
  target_lang: string;
  title_tl: string;
  title_ar: string;
  title?: LangMap;
  tags: string[];
  item_ids: string[];
  items: VocabDeckListEntry[];
  groups: Array<{
    id: string;
    title_ar: string;
    title?: LangMap;
    order?: number;
    slug?: string;
  }>;
  tab: string | null;
  key: string;
  status: 'draft' | 'published';
  source: 'vocab_levels';
  level?: string;
  topic_id?: string;
  topic_order?: number;
  deck_order?: number;
  topic_title?: LangMap;
  codes?: unknown;
  image?: unknown;
  import_report?: VocabImportReport;
};

export type ImportVocabLevelDeps = {
  known?: Map<string, Item>;
  conjugationSeed?: SeedFile;
  memoryPool?: Map<string, CustomItemFields>;
  memoryDecks?: Map<string, MemoryOfficialDeck>;
  /** Reserved concept ids across the import run (21 §8). */
  used_concepts?: Set<string>;
};

const PERSON_MAP: Record<string, Person> = {
  eu: 'eu',
  tu: 'tu',
  ele: 'ele',
  ela: 'ele',
  voce: 'ele',
  você: 'ele',
  nos: 'nos',
  nós: 'nos',
  voces: 'eles',
  vocês: 'eles',
  eles: 'eles',
  elas: 'eles',
};

const TENSE_OK = new Set<Tense>([
  'inf',
  'pres',
  'pret',
  'imperf',
  'fut',
  'cond',
  'imp',
]);

/** Strip sense note in brackets: «peso (corpo)» → «peso». */
export function stripSenseBracket(tl: string): string {
  return tl.replace(/\s*\([^)]*\)\s*$/u, '').trim();
}

export function mapVocabPos(pos: string): CustomItemPos {
  const p = pos.trim().toLowerCase();
  if (p === 'noun') return 'noun';
  if (p === 'verb') return 'verb';
  if (p === 'adj' || p === 'adjective') return 'adjective';
  return 'phrase';
}

/** Coerce file gender into schema enum m | f | n (m/f → n). */
export function mapVocabGender(
  gender: string | null | undefined,
): 'm' | 'f' | 'n' | undefined {
  if (gender == null) return undefined;
  const g = String(gender).trim().toLowerCase();
  if (g === 'm' || g === 'f' || g === 'n') return g;
  if (g === 'm/f' || g === 'f/m' || g === 'mf') return 'n';
  return undefined;
}

export function pickTitleTl(map: LangMap | undefined): string {
  if (!map) return '';
  for (const key of ['pt-PT', 'pt', 'en'] as const) {
    const v = (map[key] ?? '').trim();
    if (v) return v;
  }
  const first = Object.values(map).find((x) => typeof x === 'string' && x.trim());
  return typeof first === 'string' ? first.trim() : '';
}

export function pickTitleAr(map: LangMap | undefined): string {
  if (!map) return '';
  const v = (map.ar ?? '').trim();
  if (v) return v;
  return pickTitleTl(map);
}

export function parseVocabGroupsJson(raw: string): VocabGroupsJson {
  const data = JSON.parse(raw) as VocabGroupsJson;
  if (!data?.target_lang || !Array.isArray(data.groups)) {
    throw new Error('Invalid vocab groups JSON: need target_lang and groups');
  }
  return data;
}

export function loadVocabGroupsFile(filePath: string): VocabGroupsJson {
  return parseVocabGroupsJson(readFileSync(filePath, 'utf8'));
}

export function defaultVocabPath(level: VocabLevel): string {
  return join(
    process.cwd(),
    'content/v2/vocab',
    VOCAB_DECK_META[level].file,
  );
}

function pickMeaning(map: LangMap | undefined, key = 'ar'): string {
  if (!map) return '';
  const v = map[key] ?? map.ar ?? Object.values(map)[0];
  return typeof v === 'string' ? v : '';
}

function highlightInSentence(sentence: string, highlight: string): boolean {
  if (!highlight.trim()) return false;
  return sentence.includes(highlight);
}

function formsEqual(a: string, b: string): boolean {
  const norm = (s: string) =>
    s
      .normalize('NFC')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '');
  return norm(a) === norm(b);
}

/**
 * Exact match on tl without bracket (21 §3.2). Prefer same mapped pos when several hit.
 */
export function findExactByTlWithoutBracket(
  known: Map<string, Item>,
  tlWithBracket: string,
  pos: CustomItemPos,
): string | null {
  const bare = stripSenseBracket(tlWithBracket);
  const key = normaliseLemma(bare);
  if (!key) return null;

  const byPos = findExactOfficialItemId(known, bare, pos);
  if (byPos) return byPos;

  for (const item of known.values()) {
    const tlRaw =
      'tl' in item && typeof item.tl === 'string' ? item.tl : '';
    if (!tlRaw) continue;
    if (normaliseLemma(tlRaw) === key) return item.id;
  }
  return null;
}

export function checkConjugation(
  item: VocabJsonItem,
  seed: SeedFile,
): ConjugationFlag | null {
  const grammar = item.example?.grammar;
  if (!grammar) return null;
  if (mapVocabPos(item.pos) !== 'verb') return null;

  const lemma = stripSenseBracket(item.tl);
  const tenseRaw = grammar.tense;
  const personRaw = grammar.person;
  const person = PERSON_MAP[personRaw] ?? PERSON_MAP[personRaw.toLowerCase()];
  const tense = tenseRaw as Tense;
  const highlight = item.example.highlight;

  if (!person || !TENSE_OK.has(tense)) {
    return {
      file_id: item.id,
      tl: item.tl,
      highlight,
      expected: null,
      tense: tenseRaw,
      person: personRaw,
      reason: 'unknown_form',
    };
  }

  const verb = seed.verbs.find(
    (v) => v.lemma === normaliseLemma(lemma) || v.lemma === lemma,
  );
  if (!verb) {
    const formId = `verb.${lemma}:${tense}:${person}`;
    const resolved = resolveForm(formId, seed);
    if (!resolved) {
      return {
        file_id: item.id,
        tl: item.tl,
        highlight,
        expected: null,
        tense: tenseRaw,
        person: personRaw,
        reason: 'unknown_verb',
      };
    }
    if (!formsEqual(resolved.tl, highlight)) {
      return {
        file_id: item.id,
        tl: item.tl,
        highlight,
        expected: resolved.tl,
        tense: tenseRaw,
        person: personRaw,
        reason: 'mismatch',
      };
    }
    return null;
  }

  const formId = `verb.${verb.lemma}:${tense}:${person}`;
  const resolved = resolveForm(formId, seed);
  if (!resolved) {
    return {
      file_id: item.id,
      tl: item.tl,
      highlight,
      expected: null,
      tense: tenseRaw,
      person: personRaw,
      reason: 'unknown_form',
    };
  }
  if (!formsEqual(resolved.tl, highlight)) {
    return {
      file_id: item.id,
      tl: item.tl,
      highlight,
      expected: resolved.tl,
      tense: tenseRaw,
      person: personRaw,
      reason: 'mismatch',
    };
  }
  return null;
}

function deckEntryFromItem(
  item_id: string,
  item: VocabJsonItem,
  english: {
    concept: string;
    transfer: TransferKind;
    pivot: { lang: 'en'; word: string; sentence: string };
  },
  topicId: string,
  orderInDeck: number,
): VocabDeckListEntry {
  const exAr = pickMeaning(item.example.meaning, 'ar');
  const imageKey = sceneImageKey(english.concept);
  const sentence: VocabDeckSentence = {
    tl: item.example.tl,
    ar: exAr,
    highlight: item.example.highlight,
    meaning: { ...item.example.meaning },
    grammar: item.example.grammar,
    image: {
      ...(item.example.image ?? {}),
      key: imageKey,
    },
    ...(item.example.grammar
      ? {
          person: item.example.grammar.person,
          tense: item.example.grammar.tense,
        }
      : {}),
  };
  return {
    item_id,
    group: topicId,
    group_order: orderInDeck,
    concept: english.concept,
    concept_en: english.concept,
    transfer: english.transfer,
    pivot: english.pivot,
    tl: item.tl,
    pos: item.pos,
    example_tl: item.example.tl,
    example_ar: exAr,
    meaning: { ...item.meaning },
    sentences: [sentence],
    file_id: item.id,
  };
}

async function upsertPoolItem(
  fields: Omit<CustomItemFields, 'deck_ids'> & { deck_ids?: string[] },
  deps: ImportVocabLevelDeps,
): Promise<{ item_id: string; created: boolean }> {
  const id = fields.id;
  const say = transliteratePtToSay(stripSenseBracket(fields.tl));

  if (deps.memoryPool) {
    const existing = deps.memoryPool.get(id);
    if (existing) {
      existing.status = 'official';
      existing.source = 'vocab_levels';
      existing.priority = fields.priority;
      existing.target = fields.target;
      existing.tl = fields.tl;
      existing.ar = fields.ar;
      existing.meaning = fields.meaning;
      existing.say = say;
      existing.example_tl = fields.example_tl;
      existing.example_ar = fields.example_ar;
      existing.concept = fields.concept ?? fields.concept_en;
      existing.concept_en = fields.concept_en ?? fields.concept;
      existing.transfer = fields.transfer;
      existing.pivot = fields.pivot;
      existing.en_status = fields.en_status;
      existing.gender = fields.gender;
      existing.reviewed = true;
      return { item_id: id, created: false };
    }
    deps.memoryPool.set(id, {
      ...fields,
      say,
      deck_ids: fields.deck_ids ? [...fields.deck_ids] : [],
    });
    return { item_id: id, created: true };
  }

  if (!mongoConfigured()) throw new Error('MongoDB not configured');
  await connectMongo();
  const Model = V2CustomItemModel();
  const existing = await Model.findOne({ id }).lean();
  const $set = {
    status: 'official' as const,
    source: 'vocab_levels',
    priority: fields.priority,
    target: fields.target,
    survival: false,
    tl: fields.tl,
    gender: fields.gender,
    ar: fields.ar,
    meaning: fields.meaning,
    say,
    example_tl: fields.example_tl,
    example_ar: fields.example_ar,
    concept: fields.concept ?? fields.concept_en,
    concept_en: fields.concept_en ?? fields.concept,
    transfer: fields.transfer,
    pivot: fields.pivot,
    en_status: fields.en_status,
    lemma: fields.lemma,
    pos: fields.pos,
    target_lang: fields.target_lang,
    reviewed: true,
  };
  if (existing) {
    await Model.updateOne({ id }, { $set });
    return { item_id: id, created: false };
  }
  await Model.create({ id, ...$set, deck_ids: fields.deck_ids ?? [] });
  return { item_id: id, created: true };
}

/** Validate highlight ⊆ sentence; throw naming the item. */
export function validateVocabItem(item: VocabJsonItem): void {
  const ex = item.example;
  if (!ex?.tl?.trim()) {
    throw new Error(`Vocab item «${item.id}»: missing example.tl`);
  }
  if (!highlightInSentence(ex.tl, ex.highlight ?? '')) {
    throw new Error(
      `Vocab item «${item.id}» (${item.tl}): highlight «${ex.highlight}» not found in sentence «${ex.tl}»`,
    );
  }
  const enWord = (item.meaning?.en ?? '').trim();
  const enEx = (ex.meaning?.en ?? '').trim();
  if (!enWord || !enEx) {
    const missing: string[] = [];
    if (!enWord) missing.push('meaning.en');
    if (!enEx) missing.push('example.meaning.en');
    throw new Error(
      `Vocab item «${item.id}»: missing English base (${missing.join(', ')})`,
    );
  }
}

/**
 * Every item belongs to exactly one deck; deck.item_ids match item.deck / item.id.
 */
export function validateTopicDeckMembership(json: VocabGroupsJson): void {
  const byFileId = new Map<string, VocabJsonItem>();
  for (const topic of json.groups) {
    if (!Array.isArray(topic.decks) || !Array.isArray(topic.items)) {
      throw new Error(
        `Topic «${topic.id}»: need decks[] and items[] (21 rev. 2)`,
      );
    }
    for (const item of topic.items) {
      if (byFileId.has(item.id)) {
        throw new Error(
          `Item «${item.id}» appears in more than one topic (duplicate id)`,
        );
      }
      byFileId.set(item.id, item);
    }
  }

  const claimed = new Map<string, string>(); // file id → deck id

  for (const topic of json.groups) {
    const topicItemIds = new Set(topic.items.map((i) => i.id));
    for (const deck of topic.decks) {
      if (!Array.isArray(deck.item_ids) || deck.item_ids.length === 0) {
        throw new Error(`Deck «${deck.id}»: empty item_ids`);
      }
      for (const fileId of deck.item_ids) {
        const item = byFileId.get(fileId);
        if (!item || !topicItemIds.has(fileId)) {
          throw new Error(
            `Deck «${deck.id}»: item «${fileId}» missing from topic «${topic.id}» items`,
          );
        }
        if (item.deck !== deck.id) {
          throw new Error(
            `Item «${fileId}»: deck field «${item.deck}» ≠ deck id «${deck.id}»`,
          );
        }
        const prev = claimed.get(fileId);
        if (prev && prev !== deck.id) {
          throw new Error(
            `Item «${fileId}» listed in decks «${prev}» and «${deck.id}»`,
          );
        }
        claimed.set(fileId, deck.id);
      }
    }
    for (const item of topic.items) {
      if (!claimed.has(item.id)) {
        throw new Error(
          `Item «${item.id}» not listed in any deck.item_ids (deck=${item.deck})`,
        );
      }
      if (claimed.get(item.id) !== item.deck) {
        throw new Error(
          `Item «${item.id}»: belongs to «${item.deck}» but claimed by «${claimed.get(item.id)}»`,
        );
      }
    }
  }
}

async function upsertOfficialSmallDeck(
  fields: Omit<MemoryOfficialDeck, 'id'> & { id?: string },
  deps: ImportVocabLevelDeps,
): Promise<string> {
  if (deps.memoryDecks) {
    const memKey = `${fields.target_lang}::${fields.key}`;
    const existing = deps.memoryDecks.get(memKey);
    const deck_id = existing?.id ?? fields.id ?? `mem.${fields.key}`;
    deps.memoryDecks.set(memKey, { ...fields, id: deck_id });
    return deck_id;
  }

  if (!mongoConfigured()) throw new Error('MongoDB not configured');
  await connectMongo();
  const Model = V2OfficialDeckModel();
  const existing = await Model.findOne({
    target_lang: fields.target_lang,
    key: fields.key,
  }).lean();

  const $set = {
    target_lang: fields.target_lang,
    title_tl: fields.title_tl,
    title_ar: fields.title_ar,
    title: fields.title ?? null,
    tags: fields.tags,
    item_ids: fields.item_ids,
    items: fields.items,
    groups: fields.groups,
    tab: fields.tab,
    key: fields.key,
    status: fields.status,
    source: fields.source,
    level: fields.level ?? null,
    topic_id: fields.topic_id ?? null,
    topic_order: fields.topic_order ?? null,
    deck_order: fields.deck_order ?? null,
    topic_title: fields.topic_title ?? null,
    codes: fields.codes ?? null,
    image: fields.image ?? null,
    import_report: fields.import_report ?? null,
  };

  let deck_id: string;
  if (existing) {
    deck_id = String(existing._id);
    await Model.updateOne({ _id: existing._id }, { $set });
  } else {
    const created = await Model.create($set);
    deck_id = String(created._id);
  }

  const poolIds = fields.item_ids.filter((id) => id.startsWith('ugc.'));
  if (poolIds.length) {
    await V2CustomItemModel().updateMany(
      { id: { $in: poolIds } },
      { $addToSet: { deck_ids: deck_id } },
    );
  }
  return deck_id;
}

async function retireLegacyMegaDecks(
  target_lang: string,
  deps: ImportVocabLevelDeps,
): Promise<void> {
  if (deps.memoryDecks) {
    for (const key of LEGACY_VOCAB_MEGA_KEYS) {
      const memKey = `${target_lang}::${key}`;
      const existing = deps.memoryDecks.get(memKey);
      if (existing) {
        existing.status = 'draft';
        deps.memoryDecks.set(memKey, existing);
      }
    }
    return;
  }
  if (!mongoConfigured()) return;
  await connectMongo();
  await V2OfficialDeckModel().updateMany(
    {
      target_lang,
      tab: LEVELS_TAB,
      key: { $in: [...LEGACY_VOCAB_MEGA_KEYS] },
    },
    { $set: { status: 'draft' } },
  );
}

export async function importVocabLevel(
  json: VocabGroupsJson,
  deps: ImportVocabLevelDeps = {},
): Promise<ImportVocabLevelResult> {
  const level = String(json.level || '').toUpperCase() as VocabLevel;
  const meta = VOCAB_DECK_META[level];
  if (!meta) {
    throw new Error(`Unknown vocab level: ${json.level}`);
  }

  validateTopicDeckMembership(json);

  for (const topic of json.groups) {
    for (const item of topic.items) {
      validateVocabItem(item);
    }
  }

  const target_lang = json.target_lang || 'pt-PT';
  const known =
    deps.known ?? (await loadOfficialItemMap({ targetLang: target_lang }));
  const seed = deps.conjugationSeed ?? loadConjugationSeed();

  const exact_matches: ExactMatch[] = [];
  const near_matches: NearMatchRow[] = [];
  const conjugation_flags: ConjugationFlag[] = [];
  let pool_created = 0;
  let pool_updated = 0;
  const used_concepts = deps.used_concepts ?? new Set<string>();
  /** file id → resolved English base for deck entries */
  const englishByFileId = new Map<
    string,
    ReturnType<typeof englishBaseFromSource>
  >();

  /** file id → resolved item_id after matching / pool upsert */
  const resolvedByFileId = new Map<string, string>();
  const itemByFileId = new Map<string, VocabJsonItem>();

  const topicsSorted = [...json.groups].sort((a, b) => a.order - b.order);

  for (const topic of topicsSorted) {
    for (const item of topic.items) {
      itemByFileId.set(item.id, item);
      const base = englishBaseFromSource({
        item_id: item.id,
        meaning: item.meaning,
        example_meaning: item.example.meaning,
        concept_from_file: item.concept ?? null,
        transfer_from_file: item.transfer ?? null,
        used_concepts,
        en_status: 'approved',
      });
      englishByFileId.set(item.id, base);
      item.meaning = base.meaning;

      const pos = mapVocabPos(item.pos);
      const bare = stripSenseBracket(item.tl);

      const flag = checkConjugation(item, seed);
      if (flag) conjugation_flags.push(flag);

      const exact = findExactByTlWithoutBracket(known, item.tl, pos);
      if (exact) {
        exact_matches.push({
          file_id: item.id,
          tl: item.tl,
          tl_match: bare,
          item_id: exact,
        });
        resolvedByFileId.set(item.id, exact);
        continue;
      }

      for (const n of findNearMatches(known, bare, pos)) {
        near_matches.push({
          file_id: item.id,
          tl: item.tl,
          pos: n.pos,
          reason: n.reason,
          candidate_id: n.candidate_id,
          candidate_tl: n.candidate_tl,
        });
      }

      const lemma = normaliseLemma(bare);
      const id = customItemId(target_lang, lemma, pos);
      const ar = pickMeaning(item.meaning, 'ar');
      const exAr = pickMeaning(item.example.meaning, 'ar');
      const result = await upsertPoolItem(
        {
          id,
          target_lang,
          lemma,
          pos,
          tl: item.tl,
          gender: mapVocabGender(item.gender),
          ar,
          meaning: { ...item.meaning },
          example_tl: item.example.tl,
          example_ar: exAr,
          concept: base.concept,
          concept_en: base.concept,
          transfer: base.transfer,
          pivot: base.pivot,
          en_status: base.en_status,
          status: 'official',
          source: 'vocab_levels',
          priority: item.priority,
          target: item.target,
          reviewed: true,
          deck_ids: [],
        },
        deps,
      );
      if (result.created) pool_created += 1;
      else pool_updated += 1;
      resolvedByFileId.set(item.id, result.item_id);
    }
  }

  const smallDecks: ImportVocabSmallDeckResult[] = [];
  const allItems: VocabDeckListEntry[] = [];
  let deck_count = 0;

  for (const topic of topicsSorted) {
    const decksSorted = [...topic.decks].sort((a, b) => a.order - b.order);
    const topicGroupMeta = [
      {
        id: topic.id,
        title_ar: pickTitleAr(topic.title) || topic.id,
        title: { ...topic.title },
        order: topic.order,
        slug: topic.slug,
      },
    ];

    for (const deck of decksSorted) {
      deck_count += 1;
      const entries: VocabDeckListEntry[] = [];
      let orderInDeck = 0;
      for (const fileId of deck.item_ids) {
        orderInDeck += 1;
        const item = itemByFileId.get(fileId);
        const item_id = resolvedByFileId.get(fileId);
        if (!item || !item_id) {
          throw new Error(`Deck «${deck.id}»: unresolved item «${fileId}»`);
        }
        const en = englishByFileId.get(fileId);
        if (!en) {
          throw new Error(`Deck «${deck.id}»: missing English base for «${fileId}»`);
        }
        entries.push(
          deckEntryFromItem(item_id, item, en, topic.id, orderInDeck),
        );
      }

      const title_tl = pickTitleTl(deck.title) || deck.id;
      const title_ar = pickTitleAr(deck.title) || title_tl;
      const perDeckReport: VocabImportReport = {
        level,
        exact_matches: exact_matches.filter((m) =>
          deck.item_ids.includes(m.file_id),
        ),
        near_matches: near_matches.filter((m) =>
          deck.item_ids.includes(m.file_id),
        ),
        conjugation_flags: conjugation_flags.filter((f) =>
          deck.item_ids.includes(f.file_id),
        ),
        pool_created: 0,
        pool_updated: 0,
        topic_count: topicsSorted.length,
        deck_count: 1,
        item_count: entries.length,
        group_count: topicsSorted.length,
      };

      const deck_id = await upsertOfficialSmallDeck(
        {
          target_lang,
          title_tl,
          title_ar,
          title: { ...deck.title },
          tags: ['levels', level.toLowerCase(), topic.slug],
          item_ids: entries.map((e) => e.item_id),
          items: entries,
          groups: topicGroupMeta,
          tab: LEVELS_TAB,
          key: deck.id,
          status: 'published',
          source: 'vocab_levels',
          level,
          topic_id: topic.id,
          topic_order: topic.order,
          deck_order: deck.order,
          topic_title: { ...topic.title },
          codes: json.codes ?? null,
          image: json.image ?? null,
          import_report: perDeckReport,
        },
        deps,
      );

      smallDecks.push({
        deck_id,
        key: deck.id,
        title_tl,
        title_ar,
        topic_id: topic.id,
        item_count: entries.length,
        items: entries,
      });
      allItems.push(...entries);
    }
  }

  await retireLegacyMegaDecks(target_lang, deps);

  const report: VocabImportReport = {
    level,
    exact_matches,
    near_matches,
    conjugation_flags,
    pool_created,
    pool_updated,
    topic_count: topicsSorted.length,
    deck_count,
    item_count: allItems.length,
    group_count: topicsSorted.length,
  };

  const first = smallDecks[0];
  return {
    target_lang,
    level,
    tab: LEVELS_TAB,
    status: 'published',
    topic_count: topicsSorted.length,
    deck_count,
    item_count: allItems.length,
    group_count: topicsSorted.length,
    deck_id: first?.deck_id ?? '',
    key: first?.key ?? '',
    title_tl: meta.title_tl,
    title_ar: meta.title_ar,
    report,
    decks: smallDecks,
    items: allItems,
  };
}

export async function importAllVocabLevels(
  deps: ImportVocabLevelDeps & { levels?: VocabLevel[] } = {},
): Promise<ImportVocabLevelResult[]> {
  const levels = deps.levels ?? (['A1', 'A2', 'B1'] as VocabLevel[]);
  const out: ImportVocabLevelResult[] = [];
  for (const level of levels) {
    const json = loadVocabGroupsFile(defaultVocabPath(level));
    out.push(await importVocabLevel(json, deps));
  }
  return out;
}

export function formatVocabImportSummary(result: ImportVocabLevelResult): string {
  const r = result.report;
  const lines: string[] = [];
  lines.push(
    `Vocab ${result.level} · ${result.topic_count} topics · ${result.deck_count} decks · ${result.item_count} items · tab=${result.tab}`,
  );
  lines.push(
    `Exact matches: ${r.exact_matches.length} · Near: ${r.near_matches.length} · Conj flags: ${r.conjugation_flags.length}`,
  );
  lines.push(`Pool: created=${r.pool_created} updated=${r.pool_updated}`);
  for (const d of result.decks.slice(0, 8)) {
    lines.push(`  · ${d.key} «${d.title_ar}» · ${d.item_count} items`);
  }
  if (result.decks.length > 8) {
    lines.push(`  … +${result.decks.length - 8} more decks`);
  }
  return lines.join('\n');
}
