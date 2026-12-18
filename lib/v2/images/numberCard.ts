/** Number flashcard image keys (`num.1` … `num.100`). */
export const NUMBER_CARD_KEY_RE = /^num\.(\d+)$/;

/** Western digit string when `key` is a number card, else null. */
export function numberCardDigit(key: string): string | null {
  const m = key.match(NUMBER_CARD_KEY_RE);
  return m ? m[1]! : null;
}
