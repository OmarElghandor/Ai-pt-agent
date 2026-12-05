/**
 * Minimum line count for a clip to count as ready / publishable.
 * Scene plans (scene_key) are intentionally short (3–5); others need ≥6.
 */
export function minReadyLines(clip: {
  scene_key?: string | null;
}): number {
  return clip.scene_key ? 3 : 6;
}

/** True when status is ready|published and lines meet the scene-aware minimum. */
export function isClipReadyForListing(clip: {
  status?: string | null;
  scene_key?: string | null;
  lines?: unknown[] | null;
}): boolean {
  if (clip.status !== 'ready' && clip.status !== 'published') return false;
  return (clip.lines?.length ?? 0) >= minReadyLines(clip);
}
