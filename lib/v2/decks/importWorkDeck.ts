/**
 * Import pt-PT.deck.everyday-actions.json into an official work-tab deck (20 T1).
 *
 * Exact core matches only (lemma + pos). Near matches are reported, never linked.
 * Pool upsert by key — never duplicates. Pool items get `say` from the letter table.
 * Deck lands as published (excluded from مواضيع via tab); re-run prints a diff before write.
 */
import { readFileSync } from 'node:fs';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import type { Item } from '@/lib/v2/content/items';
import { transliteratePtToSay } from '@/lib/v2/content/translit';
import {
  V2CustomItemModel,
  V2OfficialDeckModel,
} from '@/lib/v2/mongo/models';
import bundledEverydayActions from '@/content/v2/plan/pt-PT.deck.everyday-actions.json';
import { findOfficialItemId, loadOfficialItemMap } from './items';
import {
  customItemId,
  normaliseLemma,
  type CustomItemPos,
} from './keys';
import type { CustomItemFields } from './types';

export const WORK_DECK_KEY = 'everyday-actions';
export const WORK_DECK_TAB = 'work';
/** Intensive ladder end date for Mãos à obra (20 §2.3b). */
export const WORK_DECK_INTENSIVE_UNTIL = '2027-01-18';

export type WorkDeckPriority = 'essential' | 'useful' | 'situational';
export type WorkDeckTarget = 'produce' | 'understand';

/** Authored English scene for levels-style `scene.*` keys (shared by both sentences). */
export type WorkDeckSentenceImage = {
  scene: string;
  key?: string;
};

/** Sentence on a work-deck item (JSON v2/v3). Validated fully in T1b. */
export type WorkDeckSentence = {
  tl: string;
  ar: string;
  highlight: string;
  person?: 'eu' | 'nós' | 'ele';
  tense?: 'pres' | 'pret';
  /**
   * v2: `true` | `after_stage_2`.
   * v3: first sentence carries `{ scene }`; second may keep `after_stage_2`
   * (display still shares one `scene.<concept>` image).
   */
  image?: true | 'after_stage_2' | WorkDeckSentenceImage;
};

export type WorkDeckConj = {
  presente?: { eu?: string; nós?: string; ele?: string };
  perfeito?: { eu?: string; nós?: string; ele?: string };
  note_eg?: string;
};

export type WorkDeckJsonItem = {
  group: string;
  tl: string;
  pos: CustomItemPos;
  ar: string;
  tl_f?: string;
  gender?: 'm' | 'f' | 'n';
  eg_note?: string;
  /** v1 word cards. Optional in v2 (replaced by sentences). */
  example_tl?: string;
  example_ar?: string;
  /** English meaning for image QA context (v3). */
  meaning?: { en?: string };
  /** v2/v3 sentence cards (exactly 2; validated in T1b). */
  sentences?: WorkDeckSentence[];
  conj?: WorkDeckConj;
  concept_en?: string;
  priority: WorkDeckPriority;
  target: WorkDeckTarget;
  survival: boolean;
};

export type WorkDeckImageMeta = {
  style?: string;
  palettes?: string[];
};

export type WorkDeckJson = {
  deck: {
    kind?: string;
    status?: string;
    language: string;
    title_tl: string;
    title_ar: string;
    tags?: string[];
    note?: string;
    version?: number;
    /** Levels-style style + palettes for scene image generation. */
    image?: WorkDeckImageMeta;
  };
  groups: Array<{ id: string; title_ar: string }>;
  items: WorkDeckJsonItem[];
};

/** Prefer authored examples; else first sentence (v2); else empty for pool schema. */
export function examplesFromRow(row: WorkDeckJsonItem): {
  example_tl: string;
  example_ar: string;
} {
  if (row.example_tl?.trim() && row.example_ar?.trim()) {
    return { example_tl: row.example_tl, example_ar: row.example_ar };
  }
  const s0 = row.sentences?.[0];
  if (s0?.tl && s0?.ar) {
    return { example_tl: s0.tl, example_ar: s0.ar };
  }
  return { example_tl: '', example_ar: '' };
}

export type NearMatchReason =
  | 'different_pos'
  | 'trailing_preposition'
  | 'phrase_head';

export type NearMatch = {
  tl: string;
  pos: CustomItemPos;
  reason: NearMatchReason;
  candidate_id: string;
  candidate_tl: string;
  candidate_pos?: string;
};

export type ExactMatch = {
  tl: string;
  pos: CustomItemPos;
  item_id: string;
};

export type DeckListEntry = {
  item_id: string;
  group: string;
  /** From JSON — stable scene/sentence image key even for core-matched item_ids. */
  concept_en: string;
  /** Lemma / headword from JSON (card + concept fallback). */
  tl: string;
  pos: CustomItemPos;
  /** Always from the JSON — used on the card even when item_id is a core match. */
  example_tl?: string;
  example_ar?: string;
  /** English meaning for image QA (v3). */
  meaning?: { en?: string };
  /** Sentence cards live on the deck list only (never on core items). */
  sentences?: WorkDeckSentence[];
  conj?: WorkDeckConj;
};

export type ImportDiff = {
  added: DeckListEntry[];
  removed: DeckListEntry[];
  changed: Array<{
    before: DeckListEntry;
    after: DeckListEntry;
  }>;
};

export type ImportWorkDeckResult = {
  deck_id: string;
  target_lang: string;
  title_tl: string;
  title_ar: string;
  tab: string;
  status: 'published';
  item_count: number;
  exact_matches: ExactMatch[];
  near_matches: NearMatch[];
  pool_created: number;
  pool_updated: number;
  diff: ImportDiff;
  items: DeckListEntry[];
};

export type ImportWorkDeckDeps = {
  known?: Map<string, Item>;
  /** In-memory pool for tests. */
  memoryPool?: Map<string, CustomItemFields>;
  /** In-memory official decks keyed by `${lang}::${key}`. */
  memoryDecks?: Map<
    string,
    {
      id: string;
      target_lang: string;
      title_tl: string;
      title_ar: string;
      tags: string[];
      item_ids: string[];
      items: DeckListEntry[];
      groups: Array<{ id: string; title_ar: string }>;
      tab: string | null;
      key: string;
      status: 'draft' | 'published';
      source: string;
      ladder?: 'intensive' | null;
      intensive_until?: Date | null;
      image?: WorkDeckImageMeta;
    }
  >;
  /** Called with the planned diff after loading `before`, before the deck write. */
  onDiffBeforeWrite?: (diff: ImportDiff, before: DeckListEntry[]) => void;
};

export type OfficialDeckTabId = 'work';

const TRAILING_PREP_RE = /\s+(de|em)$/i;

function itemTl(item: Item): string {
  return 'tl' in item && typeof item.tl === 'string' ? item.tl : '';
}

function itemPosLoose(item: Item): CustomItemPos | null {
  if (item.type === 'phrase') return 'phrase';
  if (item.type === 'word') {
    if (item.id.startsWith('verb.')) return 'verb';
    const g = 'gender' in item ? item.gender : undefined;
    if (g === 'm' || g === 'f') return 'noun';
    return 'noun';
  }
  return null;
}

/**
 * Exact auto-link only: same normalised lemma + same pos.
 * Unlike findOfficialItemId, does not soft-match across POS.
 */
export function findExactOfficialItemId(
  known: Map<string, Item>,
  tl: string,
  pos: CustomItemPos,
): string | null {
  const key = normaliseLemma(tl);
  if (!key) return null;

  for (const item of known.values()) {
    const tlRaw = itemTl(item);
    if (!tlRaw) continue;
    if (normaliseLemma(tlRaw) !== key) continue;
    const ip = itemPosLoose(item);
    if (ip !== pos) continue;
    if (pos === 'verb' && !item.id.startsWith('verb.') && item.type !== 'word') {
      continue;
    }
    return item.id;
  }

  if (pos === 'verb') {
    const guess = `verb.${key}`;
    if (known.has(guess)) return guess;
  }
  return null;
}

function stripTrailingPrep(lemma: string): string {
  return lemma.replace(TRAILING_PREP_RE, '').trim();
}

const PHRASE_SKIP = new Set([
  'não',
  'nao',
  'sim',
  'um',
  'uma',
  'o',
  'a',
  'os',
  'as',
  'de',
  'do',
  'da',
  'em',
  'no',
  'na',
  'por',
  'para',
  'com',
  'sem',
  'que',
  'se',
  'e',
  'ou',
  'mais',
  'já',
  'ja',
  'me',
  'te',
  'lhe',
  'nos',
  'vos',
]);

/** Content tokens of a phrase (skip clitics / negation / articles). */
export function phraseContentTokens(tl: string): string[] {
  const lemma = normaliseLemma(tl).replace(/[.…!?¿¡,;:"“”]+/g, ' ').trim();
  return lemma
    .split(/\s+/)
    .map((t) => t.replace(/^[^a-zà-ü]+|[^a-zà-ü]+$/gi, ''))
    .filter((t) => t.length >= 2 && !PHRASE_SKIP.has(t));
}

/** First content token — useful for reporting. */
export function phraseHeadLemma(tl: string): string {
  return phraseContentTokens(tl)[0] ?? '';
}

function stemPrefix(a: string, b: string): boolean {
  const n = Math.min(5, a.length, b.length);
  if (n < 4) return a === b;
  return a.slice(0, n) === b.slice(0, n);
}

export function findNearMatches(
  known: Map<string, Item>,
  tl: string,
  pos: CustomItemPos,
): NearMatch[] {
  const lemma = normaliseLemma(tl);
  if (!lemma) return [];
  const out: NearMatch[] = [];
  const seen = new Set<string>();

  const push = (m: NearMatch) => {
    const k = `${m.reason}:${m.candidate_id}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push(m);
  };

  // Same lemma, different pos
  for (const item of known.values()) {
    const tlRaw = itemTl(item);
    if (!tlRaw) continue;
    if (normaliseLemma(tlRaw) !== lemma) continue;
    const ip = itemPosLoose(item);
    if (!ip || ip === pos) continue;
    push({
      tl,
      pos,
      reason: 'different_pos',
      candidate_id: item.id,
      candidate_tl: tlRaw,
      candidate_pos: ip,
    });
  }

  // Trailing preposition: "precisar de" ↔ "precisar"
  const stripped = stripTrailingPrep(lemma);
  if (stripped && stripped !== lemma) {
    for (const tryPos of [pos, 'verb', 'phrase'] as CustomItemPos[]) {
      const id = findOfficialItemId(known, stripped, tryPos);
      if (id) {
        const item = known.get(id);
        push({
          tl,
          pos,
          reason: 'trailing_preposition',
          candidate_id: id,
          candidate_tl: item ? itemTl(item) : stripped,
          candidate_pos: item ? itemPosLoose(item) ?? undefined : tryPos,
        });
        break;
      }
    }
  }

  // Phrase whose head / content word is a core item (incl. conjugated stems)
  if (pos === 'phrase') {
    const tokens = phraseContentTokens(tl);
    let linked = false;
    for (const token of tokens) {
      for (const tryPos of ['verb', 'noun', 'adjective', 'phrase'] as CustomItemPos[]) {
        const id = findOfficialItemId(known, token, tryPos);
        if (id) {
          const item = known.get(id);
          push({
            tl,
            pos,
            reason: 'phrase_head',
            candidate_id: id,
            candidate_tl: item ? itemTl(item) : token,
            candidate_pos: item ? itemPosLoose(item) ?? undefined : tryPos,
          });
          linked = true;
          break;
        }
      }
      if (linked) break;
    }
    if (!linked) {
      for (const item of known.values()) {
        const tlRaw = itemTl(item);
        if (!tlRaw) continue;
        const cand = normaliseLemma(tlRaw);
        if (!cand || cand.length < 4) continue;
        if (!tokens.some((t) => stemPrefix(t, cand))) continue;
        push({
          tl,
          pos,
          reason: 'phrase_head',
          candidate_id: item.id,
          candidate_tl: tlRaw,
          candidate_pos: itemPosLoose(item) ?? undefined,
        });
        break;
      }
    }
  }

  return out;
}

/** «مواضيع» only lists published official decks with no tab. */
export function officialDeckAppearsInTopics(d: {
  status: string;
  tab?: string | null;
}): boolean {
  if (d.status !== 'published') return false;
  const tab = d.tab;
  return tab == null || tab === '';
}

function sentencesFingerprint(entry: DeckListEntry): string {
  return JSON.stringify({
    sentences: entry.sentences ?? null,
    conj: entry.conj ?? null,
    meaning: entry.meaning ?? null,
  });
}

/** Normalize sentence.image for deck persistence (keep scene object or flag). */
export function normalizeWorkDeckSentenceImage(
  image: WorkDeckSentence['image'],
): WorkDeckSentence['image'] {
  if (image == null) return undefined;
  if (image === true || image === 'after_stage_2') return image;
  if (typeof image === 'object' && image !== null) {
    const scene = String(image.scene ?? '').trim();
    if (!scene) return undefined;
    return image.key?.trim()
      ? { scene, key: String(image.key).trim() }
      : { scene };
  }
  return undefined;
}

export function computeDeckDiff(
  before: DeckListEntry[],
  after: DeckListEntry[],
): ImportDiff {
  const beforeById = new Map(before.map((e) => [e.item_id, e]));
  const afterById = new Map(after.map((e) => [e.item_id, e]));
  const added: DeckListEntry[] = [];
  const removed: DeckListEntry[] = [];
  const changed: ImportDiff['changed'] = [];

  for (const e of after) {
    const prev = beforeById.get(e.item_id);
    if (!prev) added.push(e);
    else if (
      prev.group !== e.group ||
      (prev.concept_en ?? '') !== (e.concept_en ?? '') ||
      (prev.tl ?? '') !== (e.tl ?? '') ||
      (prev.pos ?? '') !== (e.pos ?? '') ||
      (prev.example_tl ?? '') !== (e.example_tl ?? '') ||
      (prev.example_ar ?? '') !== (e.example_ar ?? '') ||
      sentencesFingerprint(prev) !== sentencesFingerprint(e)
    ) {
      changed.push({ before: prev, after: e });
    }
  }
  for (const e of before) {
    if (!afterById.has(e.item_id)) removed.push(e);
  }
  return { added, removed, changed };
}

/**
 * Validate JSON v2 sentences + conj (20 T1b).
 * Throws with the item `tl` named on the first failure.
 */
export function validateWorkDeckItemSentences(row: WorkDeckJsonItem): void {
  const label = row.tl;
  const sentences = row.sentences;
  if (!Array.isArray(sentences) || sentences.length !== 2) {
    throw new Error(
      `Work deck item «${label}»: need exactly 2 sentences (got ${sentences?.length ?? 0})`,
    );
  }
  for (let i = 0; i < sentences.length; i += 1) {
    const s = sentences[i]!;
    if (!s?.tl?.trim() || !s?.ar?.trim() || !s?.highlight?.trim()) {
      throw new Error(
        `Work deck item «${label}»: sentence ${i + 1} needs tl, ar, highlight`,
      );
    }
    if (!s.tl.includes(s.highlight)) {
      throw new Error(
        `Work deck item «${label}»: highlight «${s.highlight}» not found in sentence «${s.tl}»`,
      );
    }
    if (row.pos === 'verb') {
      if (!s.person || !s.tense) {
        throw new Error(
          `Work deck item «${label}»: verb sentence ${i + 1} needs person + tense`,
        );
      }
    }
  }
  if (row.pos === 'verb') {
    const conj = row.conj;
    if (!conj || typeof conj !== 'object') {
      throw new Error(`Work deck item «${label}»: verb needs conj`);
    }
    const presente = conj.presente;
    const perfeito = conj.perfeito;
    if (!presente || !perfeito) {
      throw new Error(
        `Work deck item «${label}»: conj needs presente and perfeito`,
      );
    }
    const hasEuNos =
      (presente.eu && presente.nós) || (presente.ele && !presente.eu);
    const hasPerf =
      (perfeito.eu && perfeito.nós) || (perfeito.ele && !perfeito.eu);
    // Impersonals may only carry ele; regular verbs need eu+nós.
    if (!hasEuNos && !presente.ele) {
      throw new Error(
        `Work deck item «${label}»: conj.presente needs eu+nós or ele`,
      );
    }
    if (!hasPerf && !perfeito.ele) {
      throw new Error(
        `Work deck item «${label}»: conj.perfeito needs eu+nós or ele`,
      );
    }
  }
}

export function validateWorkDeckSentences(json: WorkDeckJson): void {
  for (const row of json.items) {
    validateWorkDeckItemSentences(row);
  }
}

export function parseWorkDeckJson(raw: string): WorkDeckJson {
  const data = JSON.parse(raw) as WorkDeckJson;
  if (!data?.deck || !Array.isArray(data.items) || !Array.isArray(data.groups)) {
    throw new Error('Invalid work deck JSON: need deck, groups, items');
  }
  return data;
}

export function loadWorkDeckFile(filePath: string): WorkDeckJson {
  return parseWorkDeckJson(readFileSync(filePath, 'utf8'));
}

/**
 * Bundled everyday-actions JSON (static import → always in the Vercel bundle).
 * Prefer this over `readFile` of a cwd path in serverless.
 */
export function loadBundledWorkDeck(): WorkDeckJson {
  return bundledEverydayActions as WorkDeckJson;
}

/** True when at least one deck item has a non-empty sentences array. */
export function deckHasSentenceCards(deck: {
  items?: Array<{ sentences?: unknown }>;
}): boolean {
  return (deck.items ?? []).some(
    (entry) => Array.isArray(entry.sentences) && entry.sentences.length > 0,
  );
}

/**
 * True when any sentence card entry lacks concept_en (legacy import shape).
 * Triggers re-import so image keys can be planned.
 */
export function deckMissingConceptEn(deck: {
  items?: Array<{ sentences?: unknown; concept_en?: string | null }>;
}): boolean {
  return (deck.items ?? []).some((entry) => {
    if (!Array.isArray(entry.sentences) || entry.sentences.length === 0) {
      return false;
    }
    return !String(entry.concept_en ?? '').trim();
  });
}

/** True when first sentence has an authored English `image.scene` string. */
export function sentenceHasAuthoredScene(image: unknown): boolean {
  return (
    Boolean(image) &&
    typeof image === 'object' &&
    String((image as { scene?: unknown }).scene ?? '').trim().length > 0
  );
}

/**
 * True when the deck has sentence cards but none (or too few) carry authored
 * `sentences[0].image.scene` — levels-style scene.* generation needs them.
 */
export function deckMissingAuthoredScenes(deck: {
  items?: Array<{ sentences?: Array<{ image?: unknown }> | unknown }>;
}): boolean {
  const items = deck.items ?? [];
  if (!items.length) return true;
  let withScene = 0;
  for (const entry of items) {
    if (!Array.isArray(entry.sentences) || entry.sentences.length === 0) {
      continue;
    }
    const s0 = entry.sentences[0] as { image?: unknown };
    if (sentenceHasAuthoredScene(s0?.image)) withScene += 1;
  }
  // Legacy v2 imports have sentences but boolean `image: true` — treat as missing.
  return withScene === 0;
}

/**
 * Ensure the official work deck in Mongo has sentences + authored scenes.
 * Auto-imports the bundled JSON when missing/legacy — no admin manual import.
 */
export async function ensureWorkDeckForSceneImages(): Promise<{
  imported: boolean;
  deck_id: string | null;
}> {
  if (!mongoConfigured()) {
    return { imported: false, deck_id: null };
  }
  await connectMongo();
  const existing = await V2OfficialDeckModel()
    .findOne({
      $or: [{ key: WORK_DECK_KEY }, { tab: WORK_DECK_TAB }],
    })
    .lean();
  const items = (existing?.items as Array<{
    sentences?: Array<{ image?: unknown }>;
    concept_en?: string | null;
  }>) ?? [];
  const needsImport =
    !existing ||
    !deckHasSentenceCards({ items }) ||
    deckMissingConceptEn({ items }) ||
    deckMissingAuthoredScenes({ items });
  if (!needsImport && existing) {
    return { imported: false, deck_id: String(existing._id) };
  }
  const result = await importWorkDeck(loadBundledWorkDeck());
  return { imported: true, deck_id: result.deck_id };
}

async function upsertPoolItem(
  fields: Omit<CustomItemFields, 'deck_ids'> & { deck_ids?: string[] },
  deps: ImportWorkDeckDeps,
): Promise<{ item_id: string; created: boolean }> {
  const id = fields.id;
  const say = transliteratePtToSay(fields.tl);

  if (deps.memoryPool) {
    const existing = deps.memoryPool.get(id);
    if (existing) {
      existing.status = 'official';
      existing.source = 'work_deck';
      existing.priority = fields.priority;
      existing.target = fields.target;
      existing.survival = fields.survival;
      existing.tl = fields.tl;
      existing.tl_f = fields.tl_f;
      existing.say = say;
      existing.ar = fields.ar;
      existing.eg_note = fields.eg_note;
      existing.example_tl = fields.example_tl;
      existing.example_ar = fields.example_ar;
      existing.concept_en = fields.concept_en;
      existing.gender = fields.gender;
      existing.reviewed = true;
      if (fields.deck_ids?.[0] && !existing.deck_ids.includes(fields.deck_ids[0])) {
        existing.deck_ids.push(fields.deck_ids[0]);
      }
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
    source: 'work_deck',
    priority: fields.priority,
    target: fields.target,
    survival: fields.survival ?? false,
    tl: fields.tl,
    tl_f: fields.tl_f,
    say,
    ar: fields.ar,
    eg_note: fields.eg_note,
    example_tl: fields.example_tl,
    example_ar: fields.example_ar,
    concept_en: fields.concept_en,
    gender: fields.gender,
    lemma: fields.lemma,
    pos: fields.pos,
    target_lang: fields.target_lang,
    reviewed: true,
  };
  if (existing) {
    await Model.updateOne(
      { id },
      {
        $set,
        ...(fields.deck_ids?.[0]
          ? { $addToSet: { deck_ids: fields.deck_ids[0] } }
          : {}),
      },
    );
    return { item_id: id, created: false };
  }
  await Model.create({
    id,
    ...$set,
    deck_ids: fields.deck_ids ?? [],
  });
  return { item_id: id, created: true };
}

export function deckEntryFromRow(
  item_id: string,
  row: WorkDeckJsonItem,
): DeckListEntry {
  const examples = examplesFromRow(row);
  const meaningEn = String(row.meaning?.en ?? '').trim();
  const sentences = row.sentences?.map((s) => {
    const image = normalizeWorkDeckSentenceImage(s.image);
    const { image: _drop, ...rest } = s;
    return image !== undefined ? { ...rest, image } : { ...rest };
  });
  return {
    item_id,
    group: row.group,
    concept_en: String(row.concept_en ?? '').trim(),
    tl: String(row.tl ?? '').trim(),
    pos: row.pos,
    example_tl: examples.example_tl || undefined,
    example_ar: examples.example_ar || undefined,
    ...(meaningEn ? { meaning: { en: meaningEn } } : {}),
    ...(sentences ? { sentences } : {}),
    ...(row.conj ? { conj: row.conj } : {}),
  };
}

export async function importWorkDeck(
  json: WorkDeckJson,
  deps: ImportWorkDeckDeps = {},
): Promise<ImportWorkDeckResult> {
  const target_lang = json.deck.language || 'pt-PT';
  // v2 sentence cards: validate before any writes (20 T1b).
  if (
    json.deck.version === 2 ||
    json.items.some((i) => Array.isArray(i.sentences) && i.sentences.length > 0)
  ) {
    validateWorkDeckSentences(json);
  }

  const known =
    deps.known ?? (await loadOfficialItemMap({ targetLang: target_lang }));

  const exact_matches: ExactMatch[] = [];
  const near_matches: NearMatch[] = [];
  const items: DeckListEntry[] = [];
  let pool_created = 0;
  let pool_updated = 0;

  for (const row of json.items) {
    if (!row.group) {
      throw new Error(`Item missing group: ${row.tl}`);
    }
    const pos = row.pos;
    const examples = examplesFromRow(row);
    const exact = findExactOfficialItemId(known, row.tl, pos);
    if (exact) {
      exact_matches.push({ tl: row.tl, pos, item_id: exact });
      // Sentences stay on the deck list — never written onto the core item.
      items.push(deckEntryFromRow(exact, row));
      continue;
    }

    near_matches.push(...findNearMatches(known, row.tl, pos));

    const lemma = normaliseLemma(row.tl);
    const id = customItemId(target_lang, lemma, pos);
    const result = await upsertPoolItem(
      {
        id,
        target_lang,
        lemma,
        pos,
        tl: row.tl,
        tl_f: row.tl_f,
        gender: row.gender,
        ar: row.ar,
        eg_note: row.eg_note,
        example_tl: examples.example_tl,
        example_ar: examples.example_ar,
        concept_en: row.concept_en,
        status: 'official',
        source: 'work_deck',
        priority: row.priority,
        target: row.target,
        survival: row.survival,
        reviewed: true,
        deck_ids: [],
      },
      deps,
    );
    if (result.created) pool_created += 1;
    else pool_updated += 1;
    items.push(deckEntryFromRow(result.item_id, row));
  }

  const item_ids = items.map((i) => i.item_id);
  const groups = json.groups.map((g) => ({ id: g.id, title_ar: g.title_ar }));
  const imageMeta = json.deck.image;
  const deckFields = {
    target_lang,
    title_tl: json.deck.title_tl,
    title_ar: json.deck.title_ar,
    tags: json.deck.tags ?? [],
    item_ids,
    items,
    groups,
    tab: WORK_DECK_TAB,
    key: WORK_DECK_KEY,
    // Published so the «الشغل» tab can open sessions; excluded from مواضيع via tab.
    status: 'published' as const,
    source: 'work_deck' as const,
    ladder: 'intensive' as const,
    intensive_until: new Date(`${WORK_DECK_INTENSIVE_UNTIL}T00:00:00.000Z`),
    ...(imageMeta &&
    (imageMeta.style?.trim() ||
      (Array.isArray(imageMeta.palettes) && imageMeta.palettes.length))
      ? {
          image: {
            ...(imageMeta.style?.trim()
              ? { style: imageMeta.style.trim() }
              : {}),
            ...(Array.isArray(imageMeta.palettes) && imageMeta.palettes.length
              ? { palettes: imageMeta.palettes.map(String) }
              : {}),
          },
        }
      : {}),
  };

  // Load prior deck + print diff before any write (20 T1).
  let before: DeckListEntry[] = [];
  let deck_id: string;
  let existingMongoId: string | null = null;

  if (deps.memoryDecks) {
    const memKey = `${target_lang}::${WORK_DECK_KEY}`;
    const existing = deps.memoryDecks.get(memKey);
    before = existing?.items ? existing.items.map((e) => ({ ...e })) : [];
    deck_id = existing?.id ?? `mem.${WORK_DECK_KEY}`;
  } else {
    if (!mongoConfigured()) throw new Error('MongoDB not configured');
    await connectMongo();
    const Model = V2OfficialDeckModel();
    const existing = await Model.findOne({
      target_lang,
      key: WORK_DECK_KEY,
    }).lean();
    before =
      (existing?.items as DeckListEntry[] | undefined) ??
      (existing?.item_ids ?? []).map(
        (id: string): DeckListEntry => ({
          item_id: id,
          group: '',
          concept_en: '',
          tl: '',
          pos: 'phrase',
        }),
      );
    if (existing) {
      existingMongoId = String(existing._id);
      deck_id = existingMongoId;
    } else {
      deck_id = ''; // assigned on create below
    }
  }

  const diff = computeDeckDiff(before, items);
  deps.onDiffBeforeWrite?.(diff, before);

  if (deps.memoryDecks) {
    const memKey = `${target_lang}::${WORK_DECK_KEY}`;
    deps.memoryDecks.set(memKey, { id: deck_id, ...deckFields });
  } else {
    const Model = V2OfficialDeckModel();
    if (existingMongoId) {
      await Model.updateOne({ _id: existingMongoId }, { $set: deckFields });
    } else {
      const created = await Model.create(deckFields);
      deck_id = String(created._id);
    }
  }

  // Attach deck_id on pool items (best-effort; memory path already optional)
  if (!deps.memoryPool && mongoConfigured()) {
    const poolIds = items
      .map((i) => i.item_id)
      .filter((id) => id.startsWith('ugc.'));
    if (poolIds.length) {
      await V2CustomItemModel().updateMany(
        { id: { $in: poolIds } },
        { $addToSet: { deck_ids: deck_id } },
      );
    }
  }

  return {
    deck_id,
    target_lang,
    title_tl: json.deck.title_tl,
    title_ar: json.deck.title_ar,
    tab: WORK_DECK_TAB,
    status: 'published',
    item_count: items.length,
    exact_matches,
    near_matches,
    pool_created,
    pool_updated,
    diff,
    items,
  };
}

export function formatImportSummary(result: ImportWorkDeckResult): string {
  const lines: string[] = [];
  lines.push(
    `Work deck «${result.title_tl}» · ${result.item_count} items · status=${result.status} · tab=${result.tab}`,
  );
  lines.push(`deck_id=${result.deck_id}`);
  lines.push(
    `Exact core matches: ${result.exact_matches.length}`,
  );
  for (const m of result.exact_matches) {
    lines.push(`  ✓ ${m.tl} (${m.pos}) → ${m.item_id}`);
  }
  lines.push(`Near matches (not linked): ${result.near_matches.length}`);
  for (const m of result.near_matches) {
    lines.push(
      `  ~ ${m.tl} (${m.pos}) [${m.reason}] → ${m.candidate_id} (${m.candidate_tl})`,
    );
  }
  const sentenceCount = result.items.reduce(
    (n, e) => n + (e.sentences?.length ?? 0),
    0,
  );
  lines.push(`Sentences on deck list: ${sentenceCount}`);
  lines.push(
    `Pool: created=${result.pool_created} updated=${result.pool_updated}`,
  );
  lines.push(
    `Diff: +${result.diff.added.length} -${result.diff.removed.length} ~${result.diff.changed.length}`,
  );
  for (const e of result.diff.added) {
    lines.push(`  + ${e.item_id} [${e.group}]`);
  }
  for (const e of result.diff.removed) {
    lines.push(`  - ${e.item_id} [${e.group}]`);
  }
  for (const c of result.diff.changed) {
    const bits: string[] = [];
    if (c.before.group !== c.after.group) {
      bits.push(`group ${c.before.group} → ${c.after.group}`);
    }
    if ((c.before.concept_en ?? '') !== (c.after.concept_en ?? '')) {
      bits.push(
        `concept_en ${c.before.concept_en ?? '∅'} → ${c.after.concept_en ?? '∅'}`,
      );
    }
    if ((c.before.tl ?? '') !== (c.after.tl ?? '')) {
      bits.push(`tl ${c.before.tl ?? '∅'} → ${c.after.tl ?? '∅'}`);
    }
    if ((c.before.pos ?? '') !== (c.after.pos ?? '')) {
      bits.push(`pos ${c.before.pos ?? '∅'} → ${c.after.pos ?? '∅'}`);
    }
    if (bits.length === 0) bits.push('sentences/examples');
    lines.push(`  ~ ${c.after.item_id}: ${bits.join(', ')}`);
  }
  return lines.join('\n');
}
