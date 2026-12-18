/**
 * Layer C · week-review UI copy (25 §4). Pure — safe for client components.
 */

import { toArDigits } from '@/lib/v2/formatAr';

export type WeekProgressCounts = {
  studied: number;
  learned: number;
  total: number;
};

export function weekReviewEndTitle(week: number): string {
  return `خلصت مراجعة كروت الأسبوع ${toArDigits(week)}`;
}

export function weekReviewButtonLabel(week: number, count: number): string {
  if (count <= 0) {
    return `مفيش حاجة تتراجع في الأسبوع ده دلوقتي`;
  }
  return `راجع كروت الأسبوع ${toArDigits(week)} · ${toArDigits(count)} كارت`;
}

export function weekProgressDeltaLine(
  before: WeekProgressCounts,
  after: WeekProgressCounts,
): string {
  return `درستها ${toArDigits(before.studied)} → ${toArDigits(after.studied)} · اتحفظت ${toArDigits(before.learned)} → ${toArDigits(after.learned)}`;
}
