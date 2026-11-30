/**
 * Detect learner turns that ask for teaching / explanation.
 * Those turns may use V2_CHAT_TEACH_MODEL; others stay on V2_CHAT_MODEL.
 */
const TEACH_RE =
  /إزاي|ليه|علّميني|علمني|يعني\s*إيه|عايز(?:ة)?\s*أتعلم|como\s+se\s+diz|como\s+digo|porquê|\bporque\b/i;

export function isTeachRequest(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  return TEACH_RE.test(t);
}
