/**
 * Cached set of curriculum core item ids (for deck-only detection).
 */
import { loadCoreItemsFile } from '@/lib/v2/generation/lesson/coreItems';

let cache: Set<string> | null = null;

export function coreLessonItemIds(): ReadonlySet<string> {
  if (cache) return cache;
  const ids = new Set<string>();
  try {
    const file = loadCoreItemsFile();
    for (const day of file.days) {
      for (const item of day.core_items ?? []) {
        ids.add(item.id);
      }
    }
  } catch {
    /* empty set — treat only ugc as deck-only */
  }
  cache = ids;
  return cache;
}

/** Test helper. */
export function resetCoreLessonItemIdsCache(): void {
  cache = null;
}
