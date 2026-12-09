export {
  computeWeight,
  freqPoints,
  reusePoints,
  type ComputeWeightInput,
  type ComputeWeightResult,
} from './compute';
export {
  buildFreqRankMap,
  buildPalavrasSet,
  contentTokens,
  headWordForFreq,
  inPalavrasSet,
  lookupFreqRank,
  normalizeFreqWord,
  PALAVRAS_FALLBACK_RANK,
  type FreqRankMap,
} from './freq';
export {
  introducedDayById,
  reuseCountForItem,
  reuseCountsForFile,
} from './reuse';
export {
  CUSTOM_ONLY_WEIGHT,
  isCustomOnlyItemId,
  weightOrDefault,
} from './lookup';
export {
  buildWeightRows,
  type BuildWeightRowsOpts,
  type ItemWeightRow,
} from './buildRows';
export {
  buildWorkDeckPoolWeightRows,
  topPrioritiesAreEssential,
  OFFICIAL_POOL_WEIGHT_SOURCES,
  type WorkPoolWeightInput,
  type OfficialPoolWeightSource,
} from './workDeckRows';
export {
  loadFreqRankMap,
  recomputeItemWeights,
  weightForItemId,
} from './persist';
export {
  learnerNeed,
  priorityScore,
  type LearnerNeedInput,
} from './priorityScore';
