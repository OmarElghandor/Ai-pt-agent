/**
 * Non-Egyptian dialect markers banned in Nour free-chat replies.
 * Matches the deny list in content/v2/chat/nour.system.md.
 */
export const NON_EGYPTIAN_DIALECT_WORDS = [
  'شو',
  'وين',
  'وش',
  'كيف',
  'راح',
  'بتصير',
  'مو',
  'مازال',
  'ديالنا',
  'برشة',
  'برشا',
  'واعر',
  'هيك',
  'أيش',
  'إياها',
] as const;

/** Word-aware match for each banned token (Arabic letters as word chars). */
const DIALECT_RE = new RegExp(
  `(?:^|[^\\u0600-\\u06FF])(${NON_EGYPTIAN_DIALECT_WORDS.join('|')})(?![\\u0600-\\u06FF])`,
  'g',
);

/** Return unique banned dialect words found in text (outside or inside tags). */
export function findNonEgyptianDialect(text: string): string[] {
  if (!text) return [];
  const found = new Set<string>();
  DIALECT_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = DIALECT_RE.exec(text)) !== null) {
    const w = m[1];
    if (w) found.add(w);
  }
  return [...found];
}

export function dialectRegenNote(words: string[]): string {
  const list = words.map((w) => `«${w}»`).join(' و ');
  return (
    `REWRITE: your previous reply used non-Egyptian Arabic ${list}. ` +
    `Rewrite the whole reply without those words. Use Egyptian only ` +
    `(إيه، فين، إزاي، هـ، بيبقى، بتاعنا، كتير، كده). Keep the same <pt>…</pt> rules.`
  );
}
