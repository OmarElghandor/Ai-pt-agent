/**
 * Weight lookup for practice builders (17 §4). Custom-only → fixed 30.
 */

export const CUSTOM_ONLY_WEIGHT = 30;

/** Learner / UGC custom items (`12`) use ids like `ugc.pt-PT.…`. */
export function isCustomOnlyItemId(itemId: string): boolean {
  return itemId.startsWith('ugc.');
}

/**
 * Resolve a weight when a stored row may be missing.
 * - Stored row wins (including official work-deck pool `ugc.*` after T2 recompute).
 * - Learner custom with no row → fixed 30.
 * - Unknown official with no row → 30 fallback.
 */
export function weightOrDefault(
  itemId: string,
  stored: number | null | undefined,
): number {
  if (stored != null && Number.isFinite(stored)) {
    return Math.min(100, Math.max(0, Math.floor(stored)));
  }
  if (isCustomOnlyItemId(itemId)) return CUSTOM_ONLY_WEIGHT;
  return CUSTOM_ONLY_WEIGHT;
}
