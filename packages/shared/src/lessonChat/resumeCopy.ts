/** Resume recap line (§11) — points at the last item when known. */
export function resumeRecapEg(opts: {
  itemTl?: string | null;
  itemAr?: string | null;
  fallback?: string | null;
}): string {
  const tl = opts.itemTl?.trim();
  const ar = opts.itemAr?.trim();
  if (tl) {
    return ar
      ? `أهلاً بيك تاني! كنا واقفين عند ${tl} · ${ar}.`
      : `أهلاً بيك تاني! كنا واقفين عند ${tl}.`;
  }
  const fb = opts.fallback?.trim();
  return fb || 'أهلاً بيك تاني! كنا واقفين هنا.';
}

/** Chips still offered after some have been tapped (§4.3–4.4). */
export function remainingChips<T extends { id: string }>(
  chips: T[],
  usedIds: readonly string[],
): T[] {
  if (!usedIds.length) return chips;
  const used = new Set(usedIds);
  return chips.filter((c) => !used.has(c.id));
}
