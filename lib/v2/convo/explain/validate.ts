import { findBrazilianLeak } from '@/lib/v2/convo/output/checks';
import {
  loadConjugationSeed,
  resolveForm,
} from '@/lib/v2/content/conjugations/resolve';
import type { Person } from '@/lib/v2/content/items';
import type { RtSegment } from '@/lib/v2/rt';
import type { ExplainKind } from '@/lib/v2/convo/sideChannel/explainRequest';
import {
  findWrongTableVerbForm,
  tokenizePt,
} from '@/lib/v2/convo/tutor/plannerChecks';
import type {
  ExplainCardData,
  ExplainModelRaw,
  ExplainTableRow,
} from './types';

const PERSONS: Person[] = ['eu', 'tu', 'ele', 'nos', 'eles'];

export function verifiedPresentTable(lemma: string): ExplainTableRow[] | null {
  const seed = loadConjugationSeed();
  const verb = seed.verbs.find(
    (v) => v.verified && v.lemma.toLowerCase() === lemma.toLowerCase(),
  );
  if (!verb) return null;
  const rows: ExplainTableRow[] = [];
  for (const person of PERSONS) {
    const r = resolveForm(`verb.${verb.lemma}:pres:${person}`, seed);
    if (!r?.tl) return null;
    rows.push({
      person,
      tl: r.tl,
      irregular: r.irregular,
      group: 'verb',
    });
  }
  return rows.length === 5 ? rows : null;
}

/** Swap wrong table-verb tokens in a PT string with the closest verified form. */
export function fixVerifiedVerbForms(text: string): string {
  if (!text.trim()) return text;
  const wrong = findWrongTableVerbForm(text);
  if (!wrong) return text;
  // Drop the example if we cannot map — caller handles empty.
  const tokens = tokenizePt(text);
  const seed = loadConjugationSeed();
  // Prefer eu-pres of the related lemma when the token looks like a botch of it.
  for (const verb of seed.verbs) {
    if (!verb.verified) continue;
    const lemma = verb.lemma.toLowerCase();
    if (
      wrong.startsWith(lemma.slice(0, 3)) ||
      lemma.startsWith(wrong.slice(0, 3))
    ) {
      const eu = resolveForm(`verb.${verb.lemma}:pres:eu`, seed);
      if (eu?.tl) {
        return text.replace(new RegExp(wrong, 'ig'), eu.tl);
      }
    }
  }
  // Unmappable — drop by returning empty so validate can strip the example.
  void tokens;
  return '';
}

function whyToRt(raw: ExplainModelRaw): RtSegment[] {
  if (raw.why_parts?.length) {
    return raw.why_parts
      .filter((p) => p.text?.trim())
      .map((p) => ({
        text: p.text!.trim(),
        lang: /[\u0600-\u06FF]/.test(p.text!) ? ('eg' as const) : ('tl' as const),
        group: (p.group as RtSegment['group']) ?? 'neutral',
      }));
  }
  const eg = raw.why_eg?.trim();
  if (eg) return [{ text: eg, lang: 'eg', group: 'neutral' }];
  return [];
}

export type ValidateExplainResult =
  | { ok: true; card: ExplainCardData }
  | { ok: false; reason: string };

/**
 * Post-process model JSON: strip `say`, fix verified verbs, enforce 5-row
 * tables for table lemmas, pt-PT/BR check.
 */
export function validateExplainRaw(
  raw: ExplainModelRaw,
  kind: ExplainKind,
): ValidateExplainResult {
  // Never keep say.
  const cleaned: ExplainModelRaw = { ...raw };
  delete cleaned.say;

  let sentence = (cleaned.sentence_tl ?? '').trim();
  if (sentence) {
    const fixed = fixVerifiedVerbForms(sentence);
    if (!fixed && findWrongTableVerbForm(sentence)) {
      return { ok: false, reason: 'unverified verb form in sentence' };
    }
    if (fixed) sentence = fixed;
  }

  let example = (cleaned.example_tl ?? '').trim();
  if (example) {
    const fixed = fixVerifiedVerbForms(example);
    if (!fixed && findWrongTableVerbForm(example)) {
      example = '';
    } else if (fixed) {
      example = fixed;
    }
  }

  for (const surface of [sentence, example]) {
    if (!surface) continue;
    if (surface.includes('/')) {
      return { ok: false, reason: 'slash in tl' };
    }
    const br = findBrazilianLeak(surface);
    if (br) return { ok: false, reason: `brazilian:${br}` };
  }

  const lemma =
    cleaned.lemma?.trim().toLowerCase() ||
    inferLemmaFromQuestion(sentence + ' ' + (cleaned.meaning_eg ?? ''));

  let table: ExplainTableRow[] | undefined;
  if (lemma) {
    const verified = verifiedPresentTable(lemma);
    if (verified) {
      table = verified; // always win over model table
    } else if (cleaned.table?.length) {
      // Outside verified table — examples only, no table.
      table = undefined;
    }
  } else if (cleaned.table?.length === 5) {
    // Model claimed a table without lemma — drop unless we can verify rows.
    table = undefined;
  }

  if (cleaned.table && lemma && !verifiedPresentTable(lemma)) {
    // Logged conceptually — no table for unknown verbs.
    table = undefined;
  }

  if (!sentence && kind === 'howto') {
    return { ok: false, reason: 'missing sentence' };
  }

  const meaning = (cleaned.meaning_eg ?? '').trim() || 'هشرحهالك أكتر بعدين';
  const why_rt = whyToRt(cleaned);
  if (!why_rt.length && kind !== 'unknown') {
    why_rt.push({
      text: 'هشرحهالك أكتر بعدين',
      lang: 'eg',
      group: 'neutral',
    });
  }

  const compare =
    cleaned.compare?.length === 2
      ? ([
          {
            title: cleaned.compare[0]?.title?.trim() || 'A',
            lines: (cleaned.compare[0]?.lines ?? []).filter(Boolean),
          },
          {
            title: cleaned.compare[1]?.title?.trim() || 'B',
            lines: (cleaned.compare[1]?.lines ?? []).filter(Boolean),
          },
        ] as ExplainCardData['compare'])
      : undefined;

  const mistake =
    cleaned.mistake?.wrong && cleaned.mistake?.right
      ? {
          wrong: cleaned.mistake.wrong.trim(),
          right: cleaned.mistake.right.trim(),
          note_eg: cleaned.mistake.note_eg?.trim(),
        }
      : undefined;

  const card: ExplainCardData = {
    kind,
    sentence_tl: sentence,
    meaning_eg: meaning,
    why_rt,
    ...(example ? { example_tl: example } : {}),
    ...(cleaned.example_eg?.trim()
      ? { example_eg: cleaned.example_eg.trim() }
      : {}),
    ...(table ? { table } : {}),
    ...(cleaned.formula?.trim() ? { formula: cleaned.formula.trim() } : {}),
    ...(compare ? { compare } : {}),
    ...(mistake ? { mistake } : {}),
    ...(cleaned.try_eg?.trim() ? { try_eg: cleaned.try_eg.trim() } : {}),
    ...(cleaned.try_tl?.trim() ? { try_tl: cleaned.try_tl.trim() } : {}),
    ...(lemma ? { lemma } : {}),
    audio_key: sentence
      ? `explain:${lemma || 'line'}:${sentence.slice(0, 24)}`
      : undefined,
  };

  return { ok: true, card };
}

function inferLemmaFromQuestion(text: string): string | undefined {
  const lower = text.toLowerCase();
  const seed = loadConjugationSeed();
  for (const verb of seed.verbs) {
    if (!verb.verified) continue;
    if (lower.includes(verb.lemma.toLowerCase())) return verb.lemma;
  }
  return undefined;
}

export function fallbackExplainCard(
  kind: ExplainKind,
  question: string,
): ExplainCardData {
  return {
    kind,
    sentence_tl: '',
    meaning_eg: 'هشرحهالك أكتر بعدين',
    why_rt: [
      {
        text: `سؤال: ${question.slice(0, 60)} — هشرحهالك أكتر بعدين.`,
        lang: 'eg',
        group: 'neutral',
      },
    ],
    try_eg: 'نجرّبها؟',
  };
}
