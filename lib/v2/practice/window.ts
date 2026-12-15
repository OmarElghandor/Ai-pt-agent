/**
 * Sliding practice window of the last 3 completed core lessons (16 §3).
 * Order and skips follow study `seq` (23-weekly-home §2).
 */

import {
  completedLessonDaysBeforeCurrent,
  loadStudyOrder,
  type StudyOrderIndex,
} from '@/lib/v2/progress/studyOrder';

export type WindowLesson = {
  day: number;
  /** 1 = newest in window, 3 = oldest. */
  position: 1 | 2 | 3;
};

export type BuildWindowInput = {
  /** First day that is not completed (the learner's current day) — day id. */
  currentDay: number;
  /** Days that are completed (any order) — day ids. */
  completedDays: number[];
  /** Story / light days to skip (no core items). Optional when studyOrder given. */
  storyDays?: ReadonlySet<number> | readonly number[];
  /** Prefer seq-ordered study index when available. */
  studyOrder?: StudyOrderIndex;
};

const WINDOW_SIZE = 3;

export function buildPracticeWindow(input: BuildWindowInput): WindowLesson[] {
  const index = input.studyOrder ?? loadStudyOrder();
  if (index.days.length) {
    const days = completedLessonDaysBeforeCurrent({
      index,
      currentDay: input.currentDay,
      completedDays: input.completedDays,
      windowSize: WINDOW_SIZE,
    });
    return days.map((day, i) => ({
      day,
      position: (i + 1) as 1 | 2 | 3,
    }));
  }

  const story =
    input.storyDays instanceof Set
      ? input.storyDays
      : new Set(input.storyDays ?? []);

  const completed = [...new Set(input.completedDays)]
    .filter((d) => d < input.currentDay && Number.isFinite(d) && d >= 1)
    .filter((d) => !story.has(d))
    .sort((a, b) => b - a);

  const picked = completed.slice(0, WINDOW_SIZE);
  return picked.map((day, i) => ({
    day,
    position: (i + 1) as 1 | 2 | 3,
  }));
}

/** Cards weight by window position: 50 / 30 / 20. */
export function cardsWeightForPosition(position: 1 | 2 | 3): number {
  if (position === 1) return 0.5;
  if (position === 2) return 0.3;
  return 0.2;
}

/**
 * Default phase-1 story days (00 / 04). Pure helper for callers without a path load.
 */
export const PHASE1_STORY_DAYS = new Set([7, 14, 21, 29, 38, 46, 55]);

/**
 * Practice window = all lesson days of one curriculum week (23-weekly-home §7).
 * Newest first; positions clamp to 1|2|3 for the existing review builder weights.
 */
export function buildWeekPracticeWindow(opts: {
  weekDays: readonly number[];
  storyDays?: ReadonlySet<number> | readonly number[];
  studyOrder?: StudyOrderIndex;
}): WindowLesson[] {
  const index = opts.studyOrder ?? loadStudyOrder();
  const story =
    opts.storyDays instanceof Set
      ? opts.storyDays
      : new Set(opts.storyDays ?? []);

  const skip = new Set<number>([
    ...story,
    ...index.days.filter((d) => d.is_light || d.is_story).map((d) => d.day),
  ]);

  const days = [...new Set(opts.weekDays)]
    .filter((d) => Number.isFinite(d) && d >= 1 && !skip.has(d))
    .sort((a, b) => {
      const sa = index.byDay.get(a)?.seq ?? a;
      const sb = index.byDay.get(b)?.seq ?? b;
      return sb - sa;
    });

  return days.map((day, i) => ({
    day,
    position: Math.min(i + 1, 3) as 1 | 2 | 3,
  }));
}

/** Weekly review budget (23 §7.3): ~15 minutes / 3 rounds. */
export const WEEK_REVIEW_MINUTES = 15;
