/**
 * English base for flashcard items (21 §8.1 / task X0).
 * Concept ids slug the English headword meaning; pivot holds EN word + example sentence.
 */

export type EnglishPivot = {
  lang: 'en';
  word: string;
  sentence: string;
};

export type TransferKind = 'yes' | 'adapt' | 'no';

export type EnStatus = 'draft' | 'approved';

export type EnglishBaseFields = {
  concept: string;
  /** Legacy alias — same value as concept for image lookups. */
  concept_en: string;
  transfer: TransferKind;
  pivot: EnglishPivot;
  en_status: EnStatus;
};

/** Slug for concept ids: lowercase, hyphens, alphanumeric segments. */
export function slugifyEnglishConcept(raw: string): string {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[/\\]+/g, '-')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return s || 'item';
}

/**
 * Allocate a unique concept id from English meaning text.
 * Collisions get `-2`, `-3`, … (same English, different items).
 */
export function allocateUniqueConcept(
  englishMeaning: string,
  used: Set<string>,
): string {
  const base = slugifyEnglishConcept(englishMeaning);
  let candidate = base;
  let n = 2;
  while (used.has(candidate)) {
    candidate = `${base}-${n}`;
    n += 1;
  }
  used.add(candidate);
  return candidate;
}

export function pickLang(map: Record<string, string> | undefined, key: string): string {
  if (!map) return '';
  const v = (map[key] ?? '').trim();
  return v;
}

export function hasEnglishExample(
  meaning: Record<string, string> | undefined,
  exampleMeaning: Record<string, string> | undefined,
): boolean {
  return Boolean(pickLang(meaning, 'en') && pickLang(exampleMeaning, 'en'));
}

/** Throws naming the item id when the English base is incomplete. */
export function assertEnglishBaseReady(opts: {
  item_id: string;
  meaning?: Record<string, string>;
  example_meaning?: Record<string, string>;
}): { word_en: string; sentence_en: string } {
  const word_en = pickLang(opts.meaning, 'en');
  const sentence_en = pickLang(opts.example_meaning, 'en');
  const missing: string[] = [];
  if (!word_en) missing.push('meaning.en');
  if (!sentence_en) missing.push('example.meaning.en');
  if (missing.length) {
    throw new Error(
      `Item «${opts.item_id}»: missing English base (${missing.join(', ')})`,
    );
  }
  return { word_en, sentence_en };
}

export function buildPivotFromEnglish(opts: {
  word_en: string;
  sentence_en: string;
}): EnglishPivot {
  return {
    lang: 'en',
    word: opts.word_en.trim(),
    sentence: opts.sentence_en.trim(),
  };
}

export function englishBaseFromSource(opts: {
  item_id: string;
  meaning?: Record<string, string>;
  example_meaning?: Record<string, string>;
  concept_from_file?: string | null;
  transfer_from_file?: TransferKind | null;
  used_concepts: Set<string>;
  en_status?: EnStatus;
}): EnglishBaseFields & { meaning: Record<string, string> } {
  const { word_en, sentence_en } = assertEnglishBaseReady({
    item_id: opts.item_id,
    meaning: opts.meaning,
    example_meaning: opts.example_meaning,
  });
  const meaning = { ...(opts.meaning ?? {}), en: word_en };
  const concept =
    opts.concept_from_file?.trim() ||
    allocateUniqueConcept(word_en, opts.used_concepts);
  if (opts.concept_from_file?.trim()) {
    opts.used_concepts.add(concept);
  }
  const transfer = opts.transfer_from_file ?? 'yes';
  return {
    concept,
    concept_en: concept,
    transfer,
    pivot: buildPivotFromEnglish({ word_en, sentence_en }),
    en_status: opts.en_status ?? 'approved',
    meaning,
  };
}

export type EnglishBackfillInput = {
  id: string;
  tl: string;
  ar: string;
  example_tl?: string;
  example_ar?: string;
  meaning?: Record<string, string>;
  en_status?: EnStatus;
};

export type EnglishBackfillModel = (
  item: EnglishBackfillInput,
) => Promise<{ meaning_en: string; example_en: string; transfer?: TransferKind }>;

/**
 * Backfill draft English base from PT+AR when meaning.en is absent.
 * Skips items that already have meaning.en; skips en_status approved on re-run.
 */
export async function backfillEnglishBaseItems(opts: {
  items: EnglishBackfillInput[];
  used_concepts: Set<string>;
  model: EnglishBackfillModel;
}): Promise<{
  updated: string[];
  skipped_has_en: string[];
  skipped_approved: string[];
}> {
  const updated: string[] = [];
  const skipped_has_en: string[] = [];
  const skipped_approved: string[] = [];

  for (const row of opts.items) {
    if (row.en_status === 'approved') {
      skipped_approved.push(row.id);
      continue;
    }
    if (pickLang(row.meaning, 'en')) {
      skipped_has_en.push(row.id);
      continue;
    }
    const draft = await opts.model(row);
    const base = englishBaseFromSource({
      item_id: row.id,
      meaning: { ...(row.meaning ?? {}), en: draft.meaning_en },
      example_meaning: { en: draft.example_en },
      transfer_from_file: draft.transfer ?? 'yes',
      used_concepts: opts.used_concepts,
      en_status: 'draft',
    });
    updated.push(row.id);
    Object.assign(row, {
      meaning: base.meaning,
      concept: base.concept,
      concept_en: base.concept_en,
      transfer: base.transfer,
      pivot: base.pivot,
      en_status: base.en_status,
    });
  }

  return { updated, skipped_has_en, skipped_approved };
}