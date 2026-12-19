/** Show example whenever the face carries one (including phrases). */
export function shouldShowCardExample(face: {
  example?: string | null;
}): boolean {
  return Boolean(face.example?.trim());
}

function normCompareText(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/[…⋯]/g, '...')
    .replace(/\.{2,}/g, '...')
    .replace(/\s+/g, ' ');
}

/** True when `a` and `b` match after trim + lower (empty ≡ empty). */
export function sameText(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const x = (a ?? '').trim().toLowerCase();
  const y = (b ?? '').trim().toLowerCase();
  if (!x || !y) return !x && !y;
  return x === y;
}

/**
 * Lemma/frame duplicates the sentence: exact match, or an ellipsis template
 * whose parts appear in order in the sentence («Como se diz … em português?»
 * ↔ «Como se diz isto em português?»).
 */
export function lemmaDuplicatesSentence(
  lemma: string | null | undefined,
  sentenceTl: string | null | undefined,
): boolean {
  const L = normCompareText(lemma ?? '');
  const S = normCompareText(sentenceTl ?? '');
  if (!L) return true;
  if (!S) return false;
  if (L === S) return true;
  if (!L.includes('...')) return false;
  const parts = L.split('...')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return true;
  let rest = S;
  for (const part of parts) {
    const i = rest.indexOf(part);
    if (i < 0) return false;
    rest = rest.slice(i + part.length);
  }
  return true;
}
