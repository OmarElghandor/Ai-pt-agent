/**
 * Work-deck + levels sentence card helpers (20 §2.2b / 21 §7).
 */

import type { Person, Tense } from '@/lib/v2/content/items';
import { resolveForm } from '@/lib/v2/content/conjugations/resolve';
import type { WorkDeckConj, WorkDeckSentence } from './importWorkDeck';
import { pickMeaning } from './levelsPath';

export type SentenceOther = {
  tl: string;
  ar: string;
  highlight: string;
};

export type SentenceCardFace = {
  sentence_index: number;
  sentence_tl: string;
  sentence_ar: string;
  highlight: string;
  /** Front display: sentence with highlight wrapped for the UI. */
  blank: boolean;
  /** Image key for this sentence (falls back to .1 when .2 missing). */
  image_key: string;
  image_key_fallback: string | null;
  person?: WorkDeckSentence['person'] | string;
  tense?: WorkDeckSentence['tense'] | string;
  /** «form = person · tense» — infinitive shown separately in UI. */
  verb_line?: string | null;
  conj_table?: {
    presente: { eu?: string; nós?: string; ele?: string };
    perfeito: { eu?: string; nós?: string; ele?: string };
  } | null;
  /** Levels: small table for the used tense (eu·tu·ele·nós·eles). */
  tense_table?: Array<{ person: string; tl: string; used: boolean }> | null;
  /** The item's other sentence («مثال تاني»); null when only one sentence. */
  other_sentence: SentenceOther | null;
  /** Infinitive / headword for the word block. */
  lemma: string;
};

export type VocabCodes = {
  tense?: Record<string, Record<string, string>>;
  person?: Record<string, Record<string, string>>;
};

const PERSON_AR: Record<string, string> = {
  eu: 'أنا',
  nós: 'إحنا',
  nos: 'إحنا',
  ele: 'هو/هي',
  ela: 'هي',
  tu: 'أنتَ / أنتِ',
};

const TENSE_AR: Record<string, string> = {
  pres: 'حاضر',
  pret: 'ماضي',
};

/** Levels / library image keys: `scene.<concept>` (21 §8.2). */
export function sceneImageKey(concept: string): string {
  const c = concept.trim();
  return c ? `scene.${c}` : 'scene._';
}

/** @deprecated Use sceneImageKey(concept). Kept for older tests/callers. */
export function levelsSentenceImageKey(conceptOrLegacyId: string, _n: 1 | 2 = 1): string {
  if (conceptOrLegacyId.startsWith('sentence.')) return conceptOrLegacyId;
  return sceneImageKey(conceptOrLegacyId);
}

/** Map file person codes (ela, nos, …) onto conjugation table persons. */
export function tablePersonFor(person: string): Person {
  if (person === 'nós' || person === 'nos') return 'nos';
  if (person === 'vocês' || person === 'voces' || person === 'eles' || person === 'elas') {
    return 'eles';
  }
  if (person === 'ela' || person === 'voce' || person === 'você' || person === 'ele') {
    return 'ele';
  }
  if (person === 'tu') return 'tu';
  return 'eu';
}

export function codeLabel(
  codes: VocabCodes | null | undefined,
  kind: 'tense' | 'person',
  code: string,
  uiLang: string,
): string {
  const map = codes?.[kind]?.[code];
  if (map) {
    const fromCodes = pickMeaning(map, uiLang);
    if (fromCodes) return fromCodes;
  }
  if (kind === 'person') return PERSON_AR[code] ?? code;
  return TENSE_AR[code] ?? code;
}

/**
 * Verb line from vocab `codes` (21 §7): «apanhou = هي · ماضٍ».
 * Uses highlight (conjugated form), not the infinitive.
 */
export function buildVerbLineFromCodes(opts: {
  highlight: string;
  person: string;
  tense: string;
  codes?: VocabCodes | null;
  uiLang?: string;
}): string {
  const ui = opts.uiLang ?? 'ar';
  const person = codeLabel(opts.codes, 'person', opts.person, ui);
  const tense = codeLabel(opts.codes, 'tense', opts.tense, ui);
  return `${opts.highlight} = ${person} · ${tense}`;
}

const TENSE_TABLE_PERSONS: Person[] = ['eu', 'tu', 'ele', 'nos', 'eles'];

/** Verified-table rows for one tense; marks the used person. */
export function buildTenseTable(opts: {
  lemma: string;
  tense: string;
  person: string;
}): Array<{ person: string; tl: string; used: boolean }> | null {
  const tense = opts.tense as Tense;
  if (!['pres', 'pret', 'imperf', 'fut', 'cond', 'imp'].includes(tense)) {
    return null;
  }
  const used = tablePersonFor(opts.person);
  const rows: Array<{ person: string; tl: string; used: boolean }> = [];
  for (const p of TENSE_TABLE_PERSONS) {
    const form = resolveForm(`verb.${opts.lemma}:${tense}:${p}`);
    if (!form) continue;
    rows.push({ person: p, tl: form.tl, used: p === used });
  }
  return rows.length ? rows : null;
}

/** Same slug rules as sentenceImageKey (trim → lower → spaces to _). */
export function slugConceptEn(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, '_');
}

export function sentenceImageKey(concept_en: string, n: 1 | 2): string {
  return `sentence.${slugConceptEn(concept_en)}.${n}`;
}

/**
 * Resolve the concept slug used for work-deck sentence image keys.
 * Prefer deck-list concept_en (from import), then pool/core meta, then tl slug.
 */
export function workDeckConceptFor(
  entry: { concept_en?: string | null; tl?: string | null; item_id?: string },
  meta?: { concept_en?: string | null } | null,
): string {
  const fromEntry = entry.concept_en ? String(entry.concept_en).trim() : '';
  if (fromEntry) return slugConceptEn(fromEntry);
  const fromMeta = meta?.concept_en ? String(meta.concept_en).trim() : '';
  if (fromMeta) return slugConceptEn(fromMeta);
  const fromTl = entry.tl ? String(entry.tl).trim() : '';
  if (fromTl) return slugConceptEn(fromTl);
  return '';
}

/** Rotate: show the other sentence than last time (SRS stays on the item). */
export function nextSentenceIndex(last: number | null | undefined): 0 | 1 {
  if (last === 0) return 1;
  if (last === 1) return 0;
  return 0;
}

/**
 * Produce items from stage 2: every second review is blank recall.
 * understand never blanks.
 */
export function shouldBlankRecall(opts: {
  target: 'produce' | 'understand' | null | undefined;
  stage: number;
  reviewCount: number;
}): boolean {
  if (opts.target === 'understand') return false;
  if ((opts.stage ?? 1) < 2) return false;
  // Every second review (2nd, 4th, …) — reviewCount is prior reviews.
  return opts.reviewCount % 2 === 1;
}

export function blankSentence(tl: string, highlight: string): string {
  if (!highlight || !tl.includes(highlight)) return tl;
  return tl.replace(highlight, '______');
}

/**
 * Verb form line: «aperto = أنا · حاضر» (infinitive is separate in the UI).
 */
export function buildVerbLine(opts: {
  lemma: string;
  sentence: WorkDeckSentence;
  conj?: WorkDeckConj | null;
  codes?: VocabCodes | null;
  uiLang?: string;
}): string | null {
  const { sentence, conj } = opts;
  if (!sentence.person || !sentence.tense) return null;
  if (opts.codes) {
    return buildVerbLineFromCodes({
      highlight: sentence.highlight,
      person: sentence.person,
      tense: sentence.tense,
      codes: opts.codes,
      uiLang: opts.uiLang,
    });
  }
  const tenseKey = sentence.tense === 'pres' ? 'presente' : 'perfeito';
  const personKey = sentence.person === 'nós' ? 'nós' : sentence.person;
  const form =
    conj?.[tenseKey]?.[personKey as 'eu' | 'nós' | 'ele'] ?? sentence.highlight;
  const personAr = PERSON_AR[sentence.person] ?? sentence.person;
  const tenseAr = TENSE_AR[sentence.tense] ?? sentence.tense;
  return `${form} = ${personAr} · ${tenseAr}`;
}

export function buildSentenceCardFace(opts: {
  lemma: string;
  concept_en: string;
  sentences: WorkDeckSentence[];
  conj?: WorkDeckConj | null;
  last_sentence_index?: number | null;
  target?: 'produce' | 'understand' | null;
  stage?: number;
  review_count?: number;
  /** Which image keys are ready (optional). */
  readyImageKeys?: Set<string>;
  item_id?: string;
  /** Work deck: sentence.<concept>.n; levels: scene.<concept>. */
  image_key_mode?: 'concept' | 'item' | 'scene';
  codes?: VocabCodes | null;
  uiLang?: string;
  /** Override sentence meaning from lang map. */
  sentence_meaning?: Record<string, string> | null;
}): SentenceCardFace | null {
  if (!opts.sentences || opts.sentences.length < 1) return null;

  const dual = opts.sentences.length >= 2;
  const useSceneKey = opts.image_key_mode === 'scene';
  // Shared scene.* image always depicts sentences[0] — pin that as main so the
  // picture and the line under it stay mind-connected (work / levels scene cards).
  const index = useSceneKey
    ? 0
    : dual
      ? nextSentenceIndex(opts.last_sentence_index)
      : 0;
  const sentence = opts.sentences[index]!;
  const other = dual ? opts.sentences[(1 - index) as 0 | 1]! : null;
  const n = (index + 1) as 1 | 2;
  const useItemKey =
    opts.image_key_mode === 'item' && Boolean(opts.item_id?.trim());
  const primary = useSceneKey
    ? sceneImageKey(opts.concept_en)
    : useItemKey
      ? levelsSentenceImageKey(opts.item_id!, n)
      : sentenceImageKey(opts.concept_en, n);
  const fallbackKey = useSceneKey
    ? sceneImageKey(opts.concept_en)
    : useItemKey
      ? levelsSentenceImageKey(opts.item_id!, 1)
      : sentenceImageKey(opts.concept_en, 1);
  const ready = opts.readyImageKeys;
  const hasPrimary = !ready || ready.has(primary);
  const image_key = hasPrimary ? primary : fallbackKey;
  const image_key_fallback =
    dual && !hasPrimary && n === 2
      ? fallbackKey
      : dual && n === 2
        ? fallbackKey
        : null;

  const blank = shouldBlankRecall({
    target: opts.target,
    stage: opts.stage ?? 1,
    reviewCount: opts.review_count ?? 0,
  });

  const ui = opts.uiLang ?? 'ar';
  const sentenceAr =
    pickMeaning(opts.sentence_meaning, ui) ||
    sentence.ar;

  const verb_line = buildVerbLine({
    lemma: opts.lemma,
    sentence,
    conj: opts.conj,
    codes: opts.codes,
    uiLang: ui,
  });

  const tense_table =
    sentence.person && sentence.tense && !opts.conj
      ? buildTenseTable({
          lemma: opts.lemma,
          tense: sentence.tense,
          person: sentence.person,
        })
      : null;

  return {
    sentence_index: index,
    sentence_tl: blank
      ? blankSentence(sentence.tl, sentence.highlight)
      : sentence.tl,
    sentence_ar: sentenceAr,
    highlight: sentence.highlight,
    blank,
    image_key,
    image_key_fallback: dual && n === 2 ? image_key_fallback : null,
    person: sentence.person,
    tense: sentence.tense,
    verb_line,
    conj_table: opts.conj
      ? {
          presente: opts.conj.presente ?? {},
          perfeito: opts.conj.perfeito ?? {},
        }
      : null,
    tense_table,
    other_sentence: other
      ? {
          tl: other.tl,
          ar: other.ar,
          highlight: other.highlight,
        }
      : null,
    lemma: opts.lemma,
  };
}

/** Accept blank recall answer: ignore accents for first 14 days, then count. */
export function acceptBlankAnswer(opts: {
  expected: string;
  given: string;
  daysSinceIntro: number;
}): boolean {
  const norm = (s: string, accents: boolean) => {
    let t = s.trim().toLowerCase();
    if (!accents) {
      t = t.normalize('NFD').replace(/\p{M}/gu, '');
    }
    return t;
  };
  const accentsCount = opts.daysSinceIntro >= 14;
  return (
    norm(opts.given, accentsCount) === norm(opts.expected, accentsCount)
  );
}
