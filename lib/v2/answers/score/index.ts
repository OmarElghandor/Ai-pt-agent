export {
  normalizeSpoken,
  normalizeSpokenJoined,
  normalizeTypedExact,
  spokenExactMatch,
  typedAccentOnlyMatch,
  typedExactMatch,
} from './normalizeSpoken';
export {
  DEFAULT_SCORE_WEIGHTS,
  bandFromScore,
  computeScoreFromErrors,
  loadScoreWeights,
  type ScoreWeightConfig,
} from './weights';
export {
  SCORE_TIMEOUT_MS,
  callScoreLlm,
  getScoreModel,
  parseScoreLlmOutput,
  type ScoreLlmFn,
  type ScoreLlmOutput,
} from './llm';
export { scoreAnswer, scoreFromErrors, type ScoreAnswerOpts } from './score';
export { tryLocalNearMiss } from './localNearMiss';
export {
  SCORE_ERROR_TYPES,
  UNSURE_EG,
  courtesyTipEg,
  type ScoreBand,
  type ScoreError,
  type ScoreErrorType,
  type ScoreInputMode,
  type ScorePath,
  type ScoreRequest,
  type ScoreResult,
  type ScoreTarget,
} from './types';
