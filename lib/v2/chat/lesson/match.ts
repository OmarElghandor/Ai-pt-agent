import {
  freeTextTokens,
  levenshtein,
} from '@/lib/v2/grader/freeText';
import {
  functionWordSets,
  normToken,
} from '@/lib/v2/generation/lesson/functionWords';

/** Case + punct ignored; accents kept. */
export function normalizeExactLessonAnswer(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Accent-stripped normalize for meaning near-match.
 * Folds é/está/fica → same slot; ta → esta.
 */
export function normalizeLessonAnswer(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\b(pra|pro)\b/g, 'para')
    .replace(/\bta\b/g, 'esta')
    // fica ↔ está for place answers (é already folds to FW «e»).
    .replace(/\bfica\b/g, 'esta')
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Direction/place antonyms — extras that near these conflict with the answer. */
const CONFLICT_PAIRS: Array<[string, string]> = [
  ['direita', 'esquerda'],
  ['perto', 'longe'],
  ['frente', 'tras'],
];

function conflictsWithAnswer(learnerWord: string, answerWords: string[]): boolean {
  for (const [a, b] of CONFLICT_PAIRS) {
    const nearA = levenshtein(learnerWord, a) <= 2;
    const nearB = levenshtein(learnerWord, b) <= 2;
    if (!nearA && !nearB) continue;
    const answerHasA = answerWords.some((w) => levenshtein(w, a) <= 2);
    const answerHasB = answerWords.some((w) => levenshtein(w, b) <= 2);
    if (nearA && answerHasB && !answerHasA) return true;
    if (nearB && answerHasA && !answerHasB) return true;
  }
  return false;
}

function contentTokens(text: string): string[] {
  const fw = functionWordSets('pt-PT');
  // fica treated as FW-equivalent via normalize → esta, which is already FW.
  return freeTextTokens(normalizeLessonAnswer(text))
    .map((t) => normToken(t))
    .filter((t) => t && !fw.tokens.has(t));
}

/**
 * Strip optional leading article + place noun from plan items
 * («A farmácia está…» → «está…») so subject variants match short answers.
 */
export function stripLeadingPlaceSubject(
  text: string,
  placeNouns: string[] = [],
): string {
  const nouns = placeNouns
    .map((n) =>
      n
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replace(/^(a|o|as|os|um|uma)\s+/, '')
        .trim(),
    )
    .filter(Boolean);
  if (!nouns.length) return text;
  const nounAlt = nouns.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const re = new RegExp(
    `^\\s*(a|o|as|os)\\s+(${nounAlt})\\b[,:]?\\s*`,
    'iu',
  );
  return text.replace(re, '').trim() || text;
}

/** Default place nouns when plan items aren't passed. */
const DEFAULT_PLACE_NOUNS = [
  'farmacia',
  'cafe',
  'estacao',
  'museu',
  'supermercado',
  'banco',
  'escola',
  'casa',
  'rua',
  'praca',
];

/** Exact match: case/punct ignored, accents count. */
export function exactMatchAccepted(
  learnerText: string,
  accepted: string[],
): string | null {
  const learnerNorm = normalizeExactLessonAnswer(learnerText);
  if (!learnerNorm) return null;
  for (const ans of accepted) {
    if (normalizeExactLessonAnswer(ans) === learnerNorm) return ans;
  }
  return null;
}

/**
 * True when every accepted content word finds a learner content word
 * within edit distance ≤ 2. Learner may have extras; conflicting
 * direction/place words (present in learner but not covered by any
 * accepted content word of this answer) reject the match.
 */
function nearCoverAccepted(
  learnerWords: string[],
  answerWords: string[],
): { ok: boolean; totalDist: number } {
  if (answerWords.length === 0) return { ok: false, totalDist: 0 };
  const used = new Set<number>();
  let totalDist = 0;
  for (const a of answerWords) {
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < learnerWords.length; i++) {
      if (used.has(i)) continue;
      const l = learnerWords[i]!;
      if (l === a) {
        bestIdx = i;
        bestDist = 0;
        break;
      }
      const d = levenshtein(a, l);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx < 0 || bestDist > 2) return { ok: false, totalDist: 0 };
    used.add(bestIdx);
    totalDist += bestDist;
  }

  // Extras OK unless they clearly conflict (direita when answer is esquerda).
  for (let i = 0; i < learnerWords.length; i++) {
    if (used.has(i)) continue;
    if (conflictsWithAnswer(learnerWords[i]!, answerWords)) {
      return { ok: false, totalDist: 0 };
    }
  }
  return { ok: true, totalDist };
}

export type MeaningNearMatchOpts = {
  /** Plan-item place nouns for stripping leading «A farmácia…». */
  placeNouns?: string[];
};

/**
 * Per-word near-match (accents stripped). Returns closest accepted or null.
 * A wrong key word is never a match. Extras / subjects are allowed when
 * every accepted content word is covered within edit distance ≤ 2.
 */
export function meaningNearMatchAccepted(
  learnerText: string,
  accepted: string[],
  opts?: MeaningNearMatchOpts,
): string | null {
  const placeNouns = [
    ...DEFAULT_PLACE_NOUNS,
    ...(opts?.placeNouns ?? []),
  ];
  const stripped = stripLeadingPlaceSubject(learnerText, placeNouns);
  const learnerNorm = normalizeLessonAnswer(stripped);
  if (!learnerNorm) return null;
  const learnerWords = contentTokens(stripped);
  let best: { ans: string; dist: number } | null = null;

  for (const ans of accepted) {
    const ansNorm = normalizeLessonAnswer(ans);
    if (!ansNorm) continue;
    if (learnerNorm === ansNorm) {
      return ans;
    }
    // Also try full learner (with subject) against long accepted forms.
    const learnerFullNorm = normalizeLessonAnswer(learnerText);
    if (learnerFullNorm === ansNorm) return ans;

    const answerWords = contentTokens(ans);
    if (answerWords.length === 0) continue;

    // Prefer stripped learner; fall back to full if needed.
    let cover = nearCoverAccepted(learnerWords, answerWords);
    if (!cover.ok) {
      cover = nearCoverAccepted(contentTokens(learnerText), answerWords);
    }
    if (cover.ok) {
      if (!best || cover.totalDist < best.dist) {
        best = { ans, dist: cover.totalDist };
      }
    }
  }
  return best?.ans ?? null;
}

/** @deprecated Prefer exactMatchAccepted / meaningNearMatchAccepted. */
export function codeMatchAccepted(
  learnerText: string,
  accepted: string[],
): boolean {
  return (
    exactMatchAccepted(learnerText, accepted) != null ||
    meaningNearMatchAccepted(learnerText, accepted) != null
  );
}

export type RepeatCheckResult = {
  pass: boolean;
  accentOnly: boolean;
  /** Same length, but a content word differs (e.g. esquerda vs direita). */
  meaningMiss: boolean;
  changes: Array<{ from: string; to: string }>;
};

/**
 * Repeat check: same words, same order.
 * Accent-only differences pass; spelling within edit distance ≤ 2 also passes
 * (not accentOnly — still show the card diffs).
 */
export function checkRepeatAgainstTarget(
  learnerText: string,
  targetTl: string,
): RepeatCheckResult {
  const learnerWords = normalizeExactLessonAnswer(learnerText)
    .split(/\s+/)
    .filter(Boolean);
  const targetWords = normalizeExactLessonAnswer(targetTl)
    .split(/\s+/)
    .filter(Boolean);
  if (learnerWords.length !== targetWords.length) {
    return { pass: false, accentOnly: false, meaningMiss: false, changes: [] };
  }

  const stripAcc = (w: string) =>
    w.normalize('NFD').replace(/\p{M}/gu, '');

  let accentOnly = true;
  let meaningMiss = false;
  const changes: Array<{ from: string; to: string }> = [];
  for (let i = 0; i < targetWords.length; i++) {
    const l = learnerWords[i]!;
    const t = targetWords[i]!;
    if (l === t) continue;
    if (stripAcc(l) === stripAcc(t)) {
      changes.push({ from: l, to: t });
      continue;
    }
    const d = levenshtein(stripAcc(l), stripAcc(t));
    if (d <= 2) {
      // Spelling typo — pass, not accent-only.
      accentOnly = false;
      changes.push({ from: l, to: t });
      continue;
    }
    accentOnly = false;
    meaningMiss = true;
    changes.push({ from: l, to: t });
  }
  if (meaningMiss) {
    return { pass: false, accentOnly: false, meaningMiss: true, changes };
  }
  return {
    pass: true,
    accentOnly: accentOnly && changes.length > 0,
    meaningMiss: false,
    changes,
  };
}

/** Build simple from→to changes between learner and target for highlight. */
export function diffWordsForHighlight(
  learnerText: string,
  targetTl: string,
): Array<{ from: string; to: string }> {
  const learnerWords = normalizeExactLessonAnswer(learnerText)
    .split(/\s+/)
    .filter(Boolean);
  const targetWords = normalizeExactLessonAnswer(targetTl)
    .split(/\s+/)
    .filter(Boolean);
  const changes: Array<{ from: string; to: string }> = [];
  const n = Math.max(learnerWords.length, targetWords.length);
  for (let i = 0; i < n; i++) {
    const from = learnerWords[i] ?? '';
    const to = targetWords[i] ?? '';
    if (from === to || !to) continue;
    // Mongoose String `required` rejects ''; use a visible insert marker.
    changes.push({ from: from || '…', to });
  }
  return changes;
}
