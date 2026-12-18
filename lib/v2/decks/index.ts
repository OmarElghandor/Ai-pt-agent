/** Curriculum situation/verb decks + custom-deck helpers. */
export * from './curriculum';
export * from './keys';
export * from './types';
export {
  findOfficialItemId,
  loadOfficialItemMap,
  resolveOrCreateCustomItem,
  type ResolveCustomItemInput,
} from './items';
export { customDeckQuota } from './quota';
export {
  generateCustomDeck,
  checkGeneratedWords,
  checkTopicBlocklist,
  TOPIC_REJECT_EG,
} from './generate';
export { findExistingDecksForTopic, matchTopicAgainstDeck } from './find';
export { saveCustomDeckDraft, filterPreviewWords } from './save';
export {
  buildCustomDeckSession,
  buildSituationDeckSession,
  filterItemIdsByDeckGroup,
  pickSessionQueue,
  blankStatesAfterReset,
  deckNewCardsPerDay,
  newCardsByDayKey,
  CUSTOM_DECK_NEW_PER_DAY,
  buildRankedSessionQueue,
  workDeckDueCap,
  allowArabicToPortuguese,
  sortIdsByPriorityScore,
  capDueByScore,
  wasRatedToday,
  scoreForCard,
} from './session';
export {
  DECK_SESSION_RELEARN,
  WORK_INTENSIVE_RELEARN,
  EARLY_REVIEW_RELEARN,
  MAX_SHOWS_PER_CARD,
  advanceDeckSessionQueue,
  requeueFailedSaveCard,
  runAllCorrectSession,
  summarizeSessionCards,
  deckSessionIdleLine,
  deckSessionSummaryTitle,
  deckSessionNextReviewLine,
  dailyReviewSessionDoneLine,
  pickEarlyReviewIds,
  isDailyReviewQueueDone,
} from './sessionEnd';
export { skipInDailyCurriculum, isWorkDeckPoolItem } from './dailyExclusion';
export {
  buildSentenceCardFace,
  sentenceImageKey,
  nextSentenceIndex,
  shouldBlankRecall,
  acceptBlankAnswer,
  buildVerbLine,
  buildVerbLineFromCodes,
  levelsSentenceImageKey,
  buildTenseTable,
} from './sentenceCard';
export {
  WORK_DECK_SENTENCE_QUALITY,
  WORK_DECK_DRAIN_STEP_MAX,
  STALE_GENERATING_MS,
  isStaleGenerating,
  planDrainStep,
  planSentenceImages,
  selectEnqueueKeys,
  buildSentenceImageSpec,
  enqueueWorkDeckSentenceImages,
  loadWorkDeckSentencePlan,
  drainWorkDeckSentenceStep,
} from './sentenceImages';

export {
  ensureSituationCardBank,
  getSituationCardItems,
} from './situationBank';
export {
  enrichFlashcardExamples,
  itemsNeedingExampleEnrichment,
} from './enrichExamples';
export { getAnyDeckDetail, resolveDeckGroupTitle } from './detail';
export {
  resetDeck,
  clearRatingsForItems,
  sessionStatusAfterClear,
  itemStateResetFilter,
  userDeckResetFilter,
} from './reset';
export {
  listPublicLearnerDecks,
  listOfficialThemeDecks,
  listOfficialDecksByTab,
  addDeckToUser,
  removeDeckFromUser,
} from './public';
export { reportCustomDeck, shouldAutoHide } from './reports';
export {
  createOfficialDraftFromCustom,
  publishOfficialDeck,
} from './promote';
export {
  getWorkDeckTabHome,
  splitDueAndUnseen,
  WORK_DECK_NEW_PER_DAY,
  WORK_GROUP_CHIP_LABEL,
  type WorkDeckTabHome,
  type WorkDeckGroupSummary,
} from './workTab';
export {
  getLevelsTabHome,
  getLevelsTabMeta,
  setLevelsStartingLevel,
  type LevelsTabHome,
  type LevelsTabMeta,
  type LevelsGroupSummary,
  type LevelsDeckRow,
  type LevelsTopicSection,
  type LevelsLevelSection,
} from './levelsTab';
export {
  chunkLevelsDecks,
  type LevelsWeekChunk,
  type LevelsWeekChunkDeck,
} from './levelsWeekChunks';
export {
  excludeWorkIdsFromLayerB,
  workLayerNewCap,
  workDeckNewPerDay,
  countWorkLayerQueue,
  buildWorkHomeRow,
  type WorkHomeRow,
  type WorkLayerQueueState,
} from './reviewLayers';
export {
  weekReviewEndTitle,
  weekReviewButtonLabel,
  weekProgressDeltaLine,
  type WeekProgressCounts,
} from './weekReviewCopy';
export {
  WEEK_SESSION_CAP,
  WEEK_OPTIONAL_NEW,
  buildWeekReviewQueue,
  buildWeekReviewSession,
  countWeekReviewable,
  countWeekProgress,
  type WeekReviewQueueCard,
  type WeekReviewQueueResult,
} from './weekReviewSession';
export {
  pickLevelsPathNewIds,
  currentPathDeckKey,
  filterPathNewIds,
  isPathLocked,
  normalizeStartingLevel,
  PATH_UNLOCK_RATIO,
  PATH_UNLOCK_STAGE,
  pickMeaning as pickLevelsMeaning,
} from './levelsPath';
export * from './deckStudy';
export {
  buildUnifiedTodayExtras,
  mergeTodayQueues,
  type UnifiedTodayExtras,
} from './todaySession';
export {
  planLevelsImages,
  buildLevelsImageSpec,
  paletteForIndex,
} from './levelsImages';
export {
  WORK_DECK_KEY,
  WORK_DECK_TAB,
  findExactOfficialItemId,
  findNearMatches,
  officialDeckAppearsInTopics,
  computeDeckDiff,
  examplesFromRow,
  validateWorkDeckSentences,
  validateWorkDeckItemSentences,
  importWorkDeck,
  loadWorkDeckFile,
  parseWorkDeckJson,
  formatImportSummary,
  WORK_DECK_INTENSIVE_UNTIL,
} from './importWorkDeck';
export type {
  WorkDeckSentence,
  WorkDeckConj,
  WorkDeckJsonItem,
  WorkDeckJson,
  DeckListEntry,
} from './importWorkDeck';
export {
  LEVELS_TAB,
  VOCAB_LEVEL_KEYS,
  LEGACY_VOCAB_MEGA_KEYS,
  VOCAB_DECK_META,
  stripSenseBracket,
  mapVocabPos,
  mapVocabGender,
  pickTitleTl,
  pickTitleAr,
  parseVocabGroupsJson,
  loadVocabGroupsFile,
  defaultVocabPath,
  findExactByTlWithoutBracket,
  validateVocabItem,
  validateTopicDeckMembership,
  checkConjugation,
  importVocabLevel,
  importAllVocabLevels,
  formatVocabImportSummary,
} from './importVocabLevels';
export type {
  VocabGroupsJson,
  VocabJsonItem,
  VocabJsonDeck,
  VocabJsonGroup,
  VocabImportReport,
  ImportVocabLevelResult,
  ImportVocabSmallDeckResult,
  VocabDeckListEntry,
} from './importVocabLevels';
export {
  imageKeyForConcept,
  buildCustomDeckImageSpec,
  planFromRows,
  planDeckImages,
  enqueueCustomDeckImages,
  enqueueDeckImages,
  customDeckImageThreshold,
  posGetsImage,
  maybeEnqueueAfterAdd,
} from './images';
