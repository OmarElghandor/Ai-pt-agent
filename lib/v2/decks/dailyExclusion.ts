/**
 * Work-deck items vs curriculum daily deck (20 §2.4).
 */

/** Official work-deck pool items never enter كروت النهارده. */
export function isWorkDeckPoolItem(opts: {
  item_id: string;
  source?: string | null;
}): boolean {
  return opts.source === 'work_deck';
}

/**
 * True when this item must be skipped for today's daily curriculum cards.
 * - Work-deck pool (source work_deck) never enters the daily deck.
 * - Anything already rated today anywhere is skipped (shared SRS).
 */
export function skipInDailyCurriculum(opts: {
  item_id: string;
  source?: string | null;
  lastCardReviewLocalDate?: string | null;
  local_date: string;
}): boolean {
  if (isWorkDeckPoolItem(opts)) return true;
  if (
    opts.lastCardReviewLocalDate &&
    opts.lastCardReviewLocalDate === opts.local_date
  ) {
    return true;
  }
  return false;
}
