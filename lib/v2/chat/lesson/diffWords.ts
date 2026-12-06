/**
 * Client-safe word diff for highlight UIs.
 * Kept free of node:fs / grader so review + chat client bundles stay browser-safe.
 */

/** Case + punct ignored; accents kept. */
export function normalizeExactLessonAnswer(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Position-aligned word diffs for «قولها تاني» / correct_fixed highlights. */
export function diffWordsForHighlight(
  learnerText: string,
  targetTl: string,
): Array<{ from: string; to: string }> {
  const learnerWords = normalizeExactLessonAnswer(learnerText)
    .split(/\s+/)
    .filter(Boolean);
  const targetWords = normalizeExactLessonAnswer(targetTl)
    .split(/\s+/)
    .filter(Boolean);
  const changes: Array<{ from: string; to: string }> = [];
  const n = Math.max(learnerWords.length, targetWords.length);
  for (let i = 0; i < n; i++) {
    const from = learnerWords[i] ?? '';
    const to = targetWords[i] ?? '';
    if (from === to || !to) continue;
    // Mongoose String `required` rejects ''; use a visible insert marker.
    changes.push({ from: from || '…', to });
  }
  return changes;
}
