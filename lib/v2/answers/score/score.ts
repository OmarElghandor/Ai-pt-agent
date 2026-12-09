import { ARABIC_COACH_EG, isMostlyArabic } from '@/lib/v2/speech';
import {
  readScoreCache,
  writeScoreCache,
  type ScoreCacheKey,
} from './cache';
import { callScoreLlm, type ScoreLlmFn, type ScoreLlmOutput } from './llm';
import { tryLocalNearMiss } from './localNearMiss';
import {
  spokenExactMatch,
  typedAccentOnlyMatch,
  typedExactMatch,
} from './normalizeSpoken';
import type {
  ScoreError,
  ScorePath,
  ScoreRequest,
  ScoreResult,
} from './types';
import { courtesyTipEg, UNSURE_EG } from './types';
import {
  computeScoreFromErrors,
  loadScoreWeights,
  type ScoreWeightConfig,
} from './weights';

function tipFromCourtesyErrors(errors: ScoreError[]): string | undefined {
  const cour = errors.filter((e) => e.type === 'courtesy_missing');
  if (!cour.length) return undefined;
  const words = cour.flatMap((e) => e.words ?? []);
  return courtesyTipEg(words);
}

export type ScoreAnswerOpts = {
  /** Inject LLM (tests). */
  llm?: ScoreLlmFn;
  weights?: ScoreWeightConfig;
  /** Convo-review cache key (beat + pack version). */
  cacheKey?: Omit<ScoreCacheKey, 'transcript' | 'input_mode'> & {
    beat_id: string;
    pack_version: string;
  };
  /** Skip Mongo cache (tests). */
  skipCache?: boolean;
};

function hintForWrong(
  errors: ScoreError[],
  req: ScoreRequest,
  modelEg?: string,
): string | undefined {
  const main = errors[0]?.type;
  if (
    main === 'meaning_wrong' ||
    main === 'missing_target' ||
    main === 'wrong_item'
  ) {
    return req.target.hint_eg || modelEg;
  }
  return modelEg;
}

function withPath(result: ScoreResult, path: ScorePath): ScoreResult {
  return { ...result, path };
}

/**
 * Shared scorer (22 §4): exact → local near-miss → cache → LLM.
 * Local before cache so fresh local rules win over stale cached LLM results.
 * Learners never see the number; callers use `band`.
 */
export async function scoreAnswer(
  req: ScoreRequest,
  opts?: ScoreAnswerOpts,
): Promise<ScoreResult> {
  const weights = opts?.weights ?? loadScoreWeights();
  const text = req.transcript.trim();

  const fullCacheKey: ScoreCacheKey | null =
    opts?.cacheKey && !opts.skipCache
      ? {
          beat_id: opts.cacheKey.beat_id,
          pack_version: opts.cacheKey.pack_version,
          transcript: text,
          input_mode: req.input_mode,
        }
      : null;

  if (req.unclear) {
    return withPath(
      {
        band: 'unclear',
        errors: [],
        feedback_eg:
          req.unclear_kind === 'arabic' ? ARABIC_COACH_EG : undefined,
        called_model: false,
        not_attempt: true,
      },
      'unclear',
    );
  }

  if (!text) {
    return withPath(
      {
        band: 'unclear',
        errors: [],
        called_model: false,
        not_attempt: true,
      },
      'unclear',
    );
  }

  if (req.input_mode === 'spoken' && isMostlyArabic(text)) {
    return withPath(
      {
        band: 'unclear',
        errors: [],
        feedback_eg: ARABIC_COACH_EG,
        called_model: false,
        not_attempt: true,
      },
      'unclear',
    );
  }

  const accepted = req.target.accepted.filter((a) => a.trim());
  if (accepted.length === 0) {
    return withPath(
      {
        band: 'unclear',
        errors: [],
        feedback_eg: UNSURE_EG,
        called_model: false,
        not_attempt: true,
      },
      'unclear',
    );
  }

  // --- Exact shortcut (100, no model) ---
  if (req.input_mode === 'spoken') {
    const hit = spokenExactMatch(text, accepted);
    if (hit) {
      const result = withPath(
        {
          band: 'correct',
          score: 100,
          errors: [],
          corrected_tl: hit,
          called_model: false,
          not_attempt: false,
        },
        'exact',
      );
      if (fullCacheKey) await writeScoreCache(fullCacheKey, result, 'exact');
      return result;
    }
  } else {
    const hit = typedExactMatch(text, accepted);
    if (hit) {
      const result = withPath(
        {
          band: 'correct',
          score: 100,
          errors: [],
          corrected_tl: hit,
          called_model: false,
          not_attempt: false,
        },
        'exact',
      );
      if (fullCacheKey) await writeScoreCache(fullCacheKey, result, 'exact');
      return result;
    }
    const accentHit = typedAccentOnlyMatch(text, accepted);
    if (accentHit) {
      const computed = computeScoreFromErrors(
        [{ type: 'accent_spelling', words: [text] }],
        'typed',
        weights,
      );
      const result = withPath(
        {
          band: computed.band,
          score: computed.score,
          errors: computed.errors,
          corrected_tl: accentHit,
          called_model: false,
          not_attempt: false,
        },
        'local',
      );
      if (fullCacheKey) await writeScoreCache(fullCacheKey, result, 'local');
      return result;
    }
  }

  // --- Local near-miss rules (no model) ---
  const local = tryLocalNearMiss(
    text,
    accepted,
    req.input_mode,
    req.target.tested_item_ids,
  );
  if (local) {
    const computed = computeScoreFromErrors(
      local.errors,
      req.input_mode,
      weights,
    );
    const result = withPath(
      {
        band: computed.band,
        score: computed.score,
        errors: computed.errors,
        corrected_tl: local.corrected_tl,
        feedback_eg: hintForWrong(computed.errors, req),
        courtesy_tip_eg: tipFromCourtesyErrors(computed.errors),
        called_model: false,
        not_attempt: false,
      },
      'local',
    );
    if (fullCacheKey) await writeScoreCache(fullCacheKey, result, 'local');
    return result;
  }

  // --- Cache hit (after local so stale LLM cache cannot skip new rules) ---
  if (fullCacheKey) {
    const cached = await readScoreCache(fullCacheKey);
    if (cached) return withPath(cached, 'cache');
  }

  // --- LLM error list ---
  if (
    process.env.V2_SCORE_NO_LLM === '1' ||
    process.env.V2_SCORE_NO_LLM === 'true'
  ) {
    return withPath(
      {
        band: 'unclear',
        errors: [],
        feedback_eg: UNSURE_EG,
        called_model: false,
        not_attempt: true,
      },
      'unclear',
    );
  }
  const llm = opts?.llm ?? callScoreLlm;
  let llmOut: ScoreLlmOutput;
  try {
    llmOut = await llm(req);
  } catch {
    return withPath(
      {
        band: 'unclear',
        errors: [],
        feedback_eg: UNSURE_EG,
        called_model: true,
        not_attempt: true,
      },
      'llm',
    );
  }

  const computed = computeScoreFromErrors(
    llmOut.errors,
    req.input_mode,
    weights,
  );

  // fits_context: natural reply in the moment; pass if reply errors still ≥ 80
  if (llmOut.fits_context && computed.band !== 'wrong') {
    const result = withPath(
      {
        band: 'fits_context',
        score: computed.score,
        errors: computed.errors,
        corrected_tl: llmOut.corrected_tl,
        feedback_eg: llmOut.feedback_eg,
        courtesy_tip_eg: tipFromCourtesyErrors(computed.errors),
        next_line_fits: llmOut.next_line_fits ?? true,
        called_model: true,
        not_attempt: false,
      },
      'llm',
    );
    if (fullCacheKey) await writeScoreCache(fullCacheKey, result, 'llm');
    return result;
  }

  let corrected = llmOut.corrected_tl;
  if (!req.target.open && corrected) {
    const ok = accepted.some(
      (a) => a.trim().toLowerCase() === corrected!.trim().toLowerCase(),
    );
    if (!ok) corrected = accepted[0];
  }

  const result = withPath(
    {
      band: computed.band,
      score: computed.score,
      errors: computed.errors,
      corrected_tl: corrected || accepted[0],
      feedback_eg: hintForWrong(computed.errors, req, llmOut.feedback_eg),
      courtesy_tip_eg: tipFromCourtesyErrors(computed.errors),
      called_model: true,
      not_attempt: false,
    },
    'llm',
  );
  if (fullCacheKey) await writeScoreCache(fullCacheKey, result, 'llm');
  return result;
}

/** Pure path for golden rows that inject known errors (no model). */
export function scoreFromErrors(
  errors: ScoreError[],
  inputMode: ScoreRequest['input_mode'],
  weights?: ScoreWeightConfig,
): { score: number; band: ScoreResult['band']; errors: ScoreError[] } {
  const computed = computeScoreFromErrors(
    errors,
    inputMode,
    weights ?? loadScoreWeights(),
  );
  return computed;
}
