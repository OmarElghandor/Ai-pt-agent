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
export { skipInDailyCurriculum, isWorkDeckPoolItem } from './dailyExclusion';
export {
  buildSentenceCardFace,
  sentenceImageKey,
  nextSentenceIndex,
  shouldBlankRecall,
  acceptBlankAnswer,
  buildVerbLine,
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
