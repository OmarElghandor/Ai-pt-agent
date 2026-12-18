/**
 * Pure labels / hrefs for week tiles (23-weekly-home).
 * Safe for client — no Mongo. Learner-facing Dia labels use **seq**.
 */

import { toArDigits } from '@/lib/v2/formatAr';
import type { WeekDayDeckStatus } from '@/lib/v2/progress/weekCounts';

export function deckTileHref(deckId: string): string {
  return `/cards/deck/${encodeURIComponent(deckId)}`;
}

export function verbsTabHref(): string {
  return '/cards?tab=verbs';
}

export function dayMapHref(day: number): string {
  return `/day/${day}`;
}

/** Default lesson open target — chat mode (§3d). */
export function dayChatHref(day: number): string {
  return `/day/${day}/chat`;
}

export function isDeckTileTappable(status: WeekDayDeckStatus): boolean {
  return status !== 'locked';
}

/** Locked tile / chip label — `seq` is the learner-facing Dia number. */
export function lockedDeckLabel(seq: number): string {
  return `يفتح Dia ${seq}`;
}

/** Progress fill fractions for the two-fill bar (mastered dark, studied light). */
export function twoFillFractions(opts: {
  total: number;
  studied: number;
  mastered: number;
}): { mastered: number; studiedOnly: number } {
  const total = Math.max(0, opts.total);
  if (total <= 0) return { mastered: 0, studiedOnly: 0 };
  const mastered = Math.min(opts.mastered, opts.studied, total);
  const studied = Math.min(opts.studied, total);
  return {
    mastered: mastered / total,
    studiedOnly: Math.max(0, studied - mastered) / total,
  };
}

export function weekHeaderChip(opts: {
  /** Prefer calendar length (usually 7), not lesson_count. */
  length: number;
  firstSeq: number;
  lastSeq: number;
}): string {
  return `${toArDigits(opts.length)} أيام · Dia ${opts.firstSeq}–${opts.lastSeq}`;
}

/** Chip for lesson-day count only (usually ٦ أيام). */
export function weekLessonDaysChip(lessonCount: number): string {
  return `${toArDigits(lessonCount)} أيام`;
}

export function nextWeekLockedLabel(opts: {
  number: number;
  opens_after_seq: number;
}): string {
  return `الأسبوع ${opts.number} · بيفتح بعد Dia ${opts.opens_after_seq}`;
}
