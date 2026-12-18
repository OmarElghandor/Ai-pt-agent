/**
 * Deck / daily study session end rules — lifted to `@a-z-talkie/shared` (MB2).
 * Re-export so existing `@/lib/v2/decks/sessionEnd` imports keep working.
 */
export {
  DECK_SESSION_RELEARN,
  WORK_INTENSIVE_RELEARN,
  EARLY_REVIEW_RELEARN,
  MAX_SHOWS_PER_CARD,
  DEFAULT_RELEARN,
  applyInSessionRelearn,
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
  type RelearnPlan,
  type DeckSessionCardKind,
  type AdvanceDeckSessionResult,
} from '@a-z-talkie/shared/decks';
