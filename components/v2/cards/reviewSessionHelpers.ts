/** Pure: empty queue shows empty state, not «خلّصت». */
export function shouldShowCustomSessionDone(opts: {
  cardsLength: number;
  customDone: boolean;
  customRated: number;
}): boolean {
  if (opts.cardsLength === 0) return false;
  return opts.customDone;
}
