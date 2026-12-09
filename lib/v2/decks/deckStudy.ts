/**
 * Deck study / browse states (21 §6 / U2).
 * Item SRS writes stay on POST /api/v2/answers only.
 */

export type UserDeckStudyState = 'none' | 'browsing' | 'studying' | 'paused';

export type LastDeckChip = {
  deck_id: string;
  opened_at: string;
  mode: 'study' | 'browse';
};

export function normalizeDeckStudyState(raw: unknown): UserDeckStudyState {
  if (
    raw === 'browsing' ||
    raw === 'studying' ||
    raw === 'paused' ||
    raw === 'none'
  ) {
    return raw;
  }
  return 'none';
}

/** First open of an unstarted deck → choice screen. */
export function needsStudyChoice(state: UserDeckStudyState): boolean {
  return state === 'none' || state === 'browsing';
}

/** Reopen studying → «كمّل المذاكرة». */
export function showContinueStudy(state: UserDeckStudyState): boolean {
  return state === 'studying';
}

export function applyStudyChoice(
  choice: 'study' | 'browse',
  now = new Date(),
): {
  state: UserDeckStudyState;
  started_at: Date | null;
  paused_at: Date | null;
} {
  if (choice === 'browse') {
    return { state: 'browsing', started_at: null, paused_at: null };
  }
  return { state: 'studying', started_at: now, paused_at: null };
}

export function pauseStudying(now = new Date()): {
  state: 'paused';
  paused_at: Date;
} {
  return { state: 'paused', paused_at: now };
}

/** Path reaching a deck auto-starts studying (no choice screen). */
export function pathStartsStudying(now = new Date()): {
  state: 'studying';
  started_at: Date;
  paused_at: null;
} {
  return { state: 'studying', started_at: now, paused_at: null };
}

/**
 * Studying decks share new cards oldest-started first.
 */
export function orderStudyingDecks(
  rows: Array<{ deck_id: string; started_at: Date | string | null }>,
): string[] {
  return [...rows]
    .filter((r) => r.started_at)
    .sort((a, b) => {
      const ta = new Date(a.started_at!).getTime();
      const tb = new Date(b.started_at!).getTime();
      return ta - tb;
    })
    .map((r) => r.deck_id);
}

/** Paused: keep due of learned items; drop unlearned from new queue. */
export function includeNewFromDeckState(state: UserDeckStudyState): boolean {
  return state === 'studying';
}

export function includeDueFromDeckState(state: UserDeckStudyState): boolean {
  return state === 'studying' || state === 'paused';
}

/** Browse never writes item state — caller must skip answers API. */
export function browseWritesItemState(): false {
  return false;
}

export function pushLastDeck(
  existing: LastDeckChip[],
  next: LastDeckChip,
  max = 3,
): LastDeckChip[] {
  const rest = existing.filter((d) => d.deck_id !== next.deck_id);
  return [next, ...rest].slice(0, max);
}

/** Quiet cost line past today's automatic budget (never blocks). */
export function costLinePastBudget(opts: {
  extraNewCards: number;
  avgReviewSeconds: number;
  expectedReviewsNext7Days: number;
}): string | null {
  if (opts.extraNewCards <= 0) return null;
  const secs =
    opts.extraNewCards *
    opts.avgReviewSeconds *
    opts.expectedReviewsNext7Days;
  const mins = Math.max(1, Math.round(secs / 60));
  const ar =
    mins <= 5 ? '٥' : mins <= 10 ? '١٠' : mins <= 15 ? '١٥' : String(mins);
  return `لو كمّلت، مراجعة بكرة هتزيد حوالي ${ar} دقايق`;
}

/** Early correct review: half the normal interval step (21 §6.2). */
export function earlyReviewInterval(normalNextInterval: number): number {
  const n = Math.max(0, normalNextInterval);
  return Math.max(1, Math.floor(n / 2));
}
