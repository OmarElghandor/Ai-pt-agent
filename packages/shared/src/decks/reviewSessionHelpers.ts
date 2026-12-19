/** Pure: empty initial queue shows idle/empty, not a fake done screen. */
export function shouldShowCustomSessionDone(opts: {
  cardsLength: number;
  customDone: boolean;
  customRated: number;
  /** Remaining in-session queue length (U3). */
  queueLength?: number;
}): boolean {
  if (opts.cardsLength === 0) return false;
  if (opts.customDone) return true;
  // Rated everything and queue drained → done even if flag lagged.
  if (
    opts.customRated > 0 &&
    opts.queueLength === 0 &&
    opts.customRated >= opts.cardsLength
  ) {
    return true;
  }
  return false;
}

/** Idle when studying deck has nothing due/unlearned (U3). */
export function shouldShowDeckSessionIdle(opts: {
  cardsLength: number;
  customDone: boolean;
  customRated: number;
  browseOnly: boolean;
  earlyMode: boolean;
}): boolean {
  if (opts.browseOnly || opts.earlyMode) return false;
  if (opts.customDone) return false;
  return opts.cardsLength === 0 && opts.customRated === 0;
}
