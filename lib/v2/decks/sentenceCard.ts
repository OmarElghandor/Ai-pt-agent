/**
 * Work-deck sentence card helpers (20 §2.2b / T3c).
 */

import type { WorkDeckConj, WorkDeckSentence } from './importWorkDeck';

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
  person?: WorkDeckSentence['person'];
  tense?: WorkDeckSentence['tense'];
  /** «form = person · tense» — infinitive shown separately in UI. */
  verb_line?: string | null;
  conj_table?: {
    presente: { eu?: string; nós?: string; ele?: string };
    perfeito: { eu?: string; nós?: string; ele?: string };
  } | null;
  /** The item's other sentence («مثال تاني»). */
  other_sentence: SentenceOther;
  /** Infinitive / headword for the word block. */
  lemma: string;
};

const PERSON_AR: Record<string, string> = {
  eu: 'أنا',
  nós: 'إحنا',
  ele: 'هو/هي',
};

const TENSE_AR: Record<string, string> = {
  pres: 'حاضر',
  pret: 'ماضي',
};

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
}): string | null {
  const { sentence, conj } = opts;
  if (!sentence.person || !sentence.tense) return null;
  const tenseKey = sentence.tense === 'pres' ? 'presente' : 'perfeito';
  const personKey = sentence.person === 'nós' ? 'nós' : sentence.person;
  const form =
    conj?.[tenseKey]?.[personKey] ?? sentence.highlight;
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
}): SentenceCardFace | null {
  if (!opts.sentences || opts.sentences.length < 2) return null;
  const index = nextSentenceIndex(opts.last_sentence_index);
  const otherIndex = (1 - index) as 0 | 1;
  const sentence = opts.sentences[index]!;
  const other = opts.sentences[otherIndex]!;
  const n = (index + 1) as 1 | 2;
  const primary = sentenceImageKey(opts.concept_en, n);
  const fallbackKey = sentenceImageKey(opts.concept_en, 1);
  const ready = opts.readyImageKeys;
  const hasPrimary = !ready || ready.has(primary);
  const image_key = hasPrimary ? primary : fallbackKey;
  const image_key_fallback =
    !hasPrimary && n === 2 ? fallbackKey : n === 2 ? fallbackKey : null;

  const blank = shouldBlankRecall({
    target: opts.target,
    stage: opts.stage ?? 1,
    reviewCount: opts.review_count ?? 0,
  });

  return {
    sentence_index: index,
    sentence_tl: blank
      ? blankSentence(sentence.tl, sentence.highlight)
      : sentence.tl,
    sentence_ar: sentence.ar,
    highlight: sentence.highlight,
    blank,
    image_key,
    image_key_fallback: n === 2 ? image_key_fallback : null,
    person: sentence.person,
    tense: sentence.tense,
    verb_line: buildVerbLine({
      lemma: opts.lemma,
      sentence,
      conj: opts.conj,
    }),
    conj_table: opts.conj
      ? {
          presente: opts.conj.presente ?? {},
          perfeito: opts.conj.perfeito ?? {},
        }
      : null,
    other_sentence: {
      tl: other.tl,
      ar: other.ar,
      highlight: other.highlight,
    },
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
