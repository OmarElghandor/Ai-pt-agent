/**
 * Window key for conversation-review packs (21 §5 / 16 §3).
 * Newest-first day list → deterministic key, e.g. [6,5,4] → "6-5-4".
 */
import {
  buildPracticeWindow,
  PHASE1_STORY_DAYS,
  type WindowLesson,
} from '@/lib/v2/practice/window';

export const SEED_WINDOW_KEYS = new Set(['1', '2-1', '3-2-1']);

export function windowKeyFromDays(days: number[]): string {
  return days.filter((d) => Number.isFinite(d) && d >= 1).join('-');
}

export function windowDaysFromKey(key: string): number[] {
  return key
    .split('-')
    .map((s) => Number(s))
    .filter((n) => Number.isFinite(n) && n >= 1);
}

export function windowKeyFromLessons(lessons: WindowLesson[]): string {
  return windowKeyFromDays(lessons.map((l) => l.day));
}

/**
 * Learner's practice window for conversation review.
 * Never uses the current day number as a pack id — only completed lessons
 * (story days skipped).
 */
export function convoReviewWindow(opts: {
  currentDay: number;
  completedDays: number[];
  storyDays?: ReadonlySet<number>;
}): { days: number[]; key: string; lessons: WindowLesson[] } {
  const lessons = buildPracticeWindow({
    currentDay: opts.currentDay,
    completedDays: opts.completedDays,
    storyDays: opts.storyDays ?? PHASE1_STORY_DAYS,
  });
  const days = lessons.map((l) => l.day);
  return { days, key: windowKeyFromDays(days), lessons };
}

/** True when this window key is one of the hand-written §9 seeds. */
export function isSeedWindowKey(key: string): boolean {
  return SEED_WINDOW_KEYS.has(key);
}
