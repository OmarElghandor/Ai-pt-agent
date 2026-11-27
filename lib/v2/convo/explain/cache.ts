import type { ExplainCardData } from './types';

const memory = new Map<string, ExplainCardData>();

export function normalizeExplainQuestion(q: string): string {
  return q
    .trim()
    .toLowerCase()
    .replace(/[؟?!.،,]+/g, '')
    .replace(/\s+/g, ' ');
}

export function explainCacheKey(
  language: string,
  question: string,
): string {
  return `${language}::${normalizeExplainQuestion(question)}`;
}

export function getCachedExplain(
  language: string,
  question: string,
): ExplainCardData | null {
  const hit = memory.get(explainCacheKey(language, question));
  return hit ? { ...hit, from_cache: true } : null;
}

export function setCachedExplain(
  language: string,
  question: string,
  card: ExplainCardData,
): void {
  memory.set(explainCacheKey(language, question), {
    ...card,
    from_cache: false,
  });
}

/** Test helper. */
export function clearExplainCache(): void {
  memory.clear();
}
