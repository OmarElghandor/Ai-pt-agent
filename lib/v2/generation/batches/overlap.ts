/**
 * Day/range overlap helpers for admin UI locks (parallel non-overlapping batches).
 */

export function activeBatchDaySet(
  days: number[] | null | undefined,
): Set<number> {
  return new Set(days ?? []);
}

export function rangeOverlapsActive(
  from: number,
  to: number,
  activeDays: Set<number>,
): boolean {
  if (!activeDays.size) return false;
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  for (let d = lo; d <= hi; d += 1) {
    if (activeDays.has(d)) return true;
  }
  return false;
}

export function dayInActiveBatch(
  day: number,
  activeDays: Set<number>,
): boolean {
  return activeDays.has(day);
}
