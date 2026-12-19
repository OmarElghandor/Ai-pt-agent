/** Arabic strings that would render for a reveal state. Unrevealed rows stay null. */
export function visibleArabic(
  lines: Array<{ ar: string }>,
  revealed: number,
): Array<string | null> {
  return lines.map((l, i) => (i < revealed ? l.ar : null));
}
