export {
  advanceAfterAnswer,
  bridgeLine,
  currentNextLine,
  isBridgeYes,
  isNegativeAnswer,
  openModeLine,
  openingNextLine,
  parseFreeThreadStep,
  THREADS_DONE_COACH_EG,
  type AdvanceFreeCursorResult,
  type FreeNextLine,
  type FreeThreadStep,
} from './nextLine';

export {
  composeOpeningBubbleAr,
  composeOpeningBubbleTl,
  fillNameSlot,
  sanitizeLearnerName,
} from './opening';

export { authoredLinesForWarm } from './warmAudio';

export {
  coachPhrasesEqual,
  consumeCoachPhraseOnLearnerTurn,
  extractCoachPhrase,
  normalizeCoachPhrase,
  setCoachPhrase,
  type CoachPhraseState,
} from './coachPhrase';
