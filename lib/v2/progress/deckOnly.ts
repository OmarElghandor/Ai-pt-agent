/**
 * Deck-only items (24 §2.2): not taught as curriculum core items.
 * They graduate on interval ≥ 21 alone; cards can advance them to stage 3.
 */

/** Pure: custom ugc ids are always deck-only. */
export function isUgcItemId(itemId: string): boolean {
  return itemId.startsWith('ugc.');
}

/**
 * Deck-only when custom, or when not present in the lesson core-item bank.
 * Pass `coreLessonIds` from the curriculum; if omitted, only `ugc.*` counts.
 */
export function isDeckOnlyItem(
  itemId: string,
  coreLessonIds?: ReadonlySet<string> | null,
): boolean {
  if (isUgcItemId(itemId)) return true;
  if (coreLessonIds) return !coreLessonIds.has(itemId);
  return false;
}
