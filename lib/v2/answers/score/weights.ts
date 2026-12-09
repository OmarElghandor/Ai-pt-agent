import type { ScoreBand, ScoreError, ScoreErrorType, ScoreInputMode } from './types';

export type ScoreWeightConfig = {
  /** Flat deductions. */
  deduct: Partial<Record<ScoreErrorType, number>>;
  /** If present, final score cannot exceed this. */
  caps: Partial<Record<ScoreErrorType, number>>;
  /** accent_spelling: spoken / typed points; typed capped at maxDeduct. */
  accent_spelling: { spoken: number; typed: number; typedMax: number };
  thresholds: { correct: number; correct_fixed: number };
};

export const DEFAULT_SCORE_WEIGHTS: ScoreWeightConfig = {
  deduct: {
    verb_form: 15,
    missing_part: 15,
    agreement: 10,
    register: 10,
    brazilian: 10,
    word_order: 10,
    small_word: 5,
    courtesy_missing: 0,
    extra_wrong_word: 5,
    harmless_extra: 0,
  },
  caps: {
    meaning_wrong: 60,
    missing_target: 60,
    wrong_item: 70,
  },
  accent_spelling: { spoken: 0, typed: 3, typedMax: 6 },
  thresholds: { correct: 95, correct_fixed: 80 },
};

/** Parse `V2_SCORE_WEIGHTS` JSON overlay (partial). */
export function loadScoreWeights(
  envRaw: string | undefined = process.env.V2_SCORE_WEIGHTS,
): ScoreWeightConfig {
  const base: ScoreWeightConfig = {
    deduct: { ...DEFAULT_SCORE_WEIGHTS.deduct },
    caps: { ...DEFAULT_SCORE_WEIGHTS.caps },
    accent_spelling: { ...DEFAULT_SCORE_WEIGHTS.accent_spelling },
    thresholds: { ...DEFAULT_SCORE_WEIGHTS.thresholds },
  };
  if (!envRaw?.trim()) return base;
  try {
    const parsed = JSON.parse(envRaw) as Partial<ScoreWeightConfig>;
    if (parsed.deduct) Object.assign(base.deduct, parsed.deduct);
    if (parsed.caps) Object.assign(base.caps, parsed.caps);
    if (parsed.accent_spelling) {
      Object.assign(base.accent_spelling, parsed.accent_spelling);
    }
    if (parsed.thresholds) Object.assign(base.thresholds, parsed.thresholds);
  } catch {
    console.warn('[score] V2_SCORE_WEIGHTS invalid JSON; using defaults');
  }
  return base;
}

export function bandFromScore(
  score: number,
  thresholds: ScoreWeightConfig['thresholds'] = DEFAULT_SCORE_WEIGHTS.thresholds,
): Exclude<ScoreBand, 'unclear'> {
  if (score >= thresholds.correct) return 'correct';
  if (score >= thresholds.correct_fixed) return 'correct_fixed';
  return 'wrong';
}

/**
 * Code computes the score from the error list. The model never writes the number.
 */
export function computeScoreFromErrors(
  errors: ScoreError[],
  inputMode: ScoreInputMode,
  weights: ScoreWeightConfig = loadScoreWeights(),
): { score: number; band: Exclude<ScoreBand, 'unclear'>; errors: ScoreError[] } {
  let score = 100;
  let accentTypedDeduct = 0;
  const kept: ScoreError[] = [];

  for (const err of errors) {
    if (err.type === 'accent_spelling') {
      if (inputMode === 'spoken') {
        // 0 points when spoken — keep for logging if useful, no deduct
        kept.push(err);
        continue;
      }
      const next = Math.min(
        weights.accent_spelling.typed,
        weights.accent_spelling.typedMax - accentTypedDeduct,
      );
      if (next > 0) {
        score -= next;
        accentTypedDeduct += next;
        kept.push(err);
      }
      continue;
    }
    if (err.type === 'harmless_extra') {
      kept.push(err);
      continue;
    }
    if (err.type === 'courtesy_missing') {
      // 0 points — tip only; keep for UI tip (22 §4.2)
      kept.push(err);
      continue;
    }
    const deduct = weights.deduct[err.type];
    if (typeof deduct === 'number') {
      score -= deduct;
      kept.push(err);
      continue;
    }
    if (weights.caps[err.type] != null) {
      // Cap types: keep error; apply cap after loop
      kept.push(err);
      continue;
    }
    // Unknown type already filtered before call — drop
  }

  let minCap = 100;
  for (const err of kept) {
    const cap = weights.caps[err.type];
    if (typeof cap === 'number') minCap = Math.min(minCap, cap);
  }
  if (minCap < 100) score = Math.min(score, minCap);

  score = Math.max(0, Math.min(100, score));
  return {
    score,
    band: bandFromScore(score, weights.thresholds),
    errors: kept.filter((e) => e.type !== 'harmless_extra'),
  };
}
