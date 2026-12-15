/**
 * Shared study order (23-weekly-home §2): seq, weeks, light days.
 * Unlocking, current day, review window, and «Dia N» follow seq — not day id.
 */

import {
  listDaySpecs,
  type DayKind,
  type DaySpec,
} from '@/lib/v2/generation/lesson/daySpec';
import { DEFAULT_DAY_SPEC_LANG } from '@/lib/v2/generation/lesson/daySpec';

export type StudyDay = {
  day: number;
  seq: number;
  week: number;
  kind: DayKind;
  is_story: boolean;
  is_light: boolean;
  is_test: boolean;
  title_tl: string;
  title_ar: string;
};

export type StudyOrderIndex = {
  days: StudyDay[];
  byDay: Map<number, StudyDay>;
  bySeq: Map<number, StudyDay>;
};

function studyDayFromSpec(spec: DaySpec): StudyDay {
  return {
    day: spec.day,
    seq: spec.seq,
    week: spec.week,
    kind: spec.kind,
    is_story: spec.kind === 'story',
    is_light: spec.kind === 'light',
    is_test: spec.kind === 'test',
    title_tl: spec.title.tl,
    title_ar: spec.title.ar,
  };
}

/** Load plan days ordered by seq. */
export function loadStudyOrder(
  lang: string = DEFAULT_DAY_SPEC_LANG,
): StudyOrderIndex {
  const specs = listDaySpecs(lang);
  const days = specs.map(studyDayFromSpec);
  const byDay = new Map(days.map((d) => [d.day, d]));
  const bySeq = new Map(days.map((d) => [d.seq, d]));
  return { days, byDay, bySeq };
}

export function seqOfDay(
  index: StudyOrderIndex,
  day: number,
): number | null {
  return index.byDay.get(day)?.seq ?? null;
}

export function dayOfSeq(
  index: StudyOrderIndex,
  seq: number,
): number | null {
  return index.bySeq.get(seq)?.day ?? null;
}

/** Learner-facing label uses seq. */
export function diaLabel(seq: number): string {
  return `Dia ${seq}`;
}

export function isLightDay(index: StudyOrderIndex, day: number): boolean {
  return Boolean(index.byDay.get(day)?.is_light);
}

/** Story day or kind:light — week's rest; never affects streak. */
export function isRestDay(index: StudyOrderIndex, day: number): boolean {
  const d = index.byDay.get(day);
  return Boolean(d?.is_story || d?.is_light);
}

export function isStoryOrLightDay(
  index: StudyOrderIndex,
  day: number,
): boolean {
  return isRestDay(index, day);
}

/**
 * Current day = first day in seq order that is not completed.
 * Returns the day id (for progress docs), not seq.
 */
export function currentDayFromCompletedBySeq(
  completedDays: number[],
  index: StudyOrderIndex,
): number {
  const done = new Set(
    completedDays
      .filter((d) => Number.isFinite(d) && d >= 1)
      .map((d) => Math.floor(d)),
  );
  for (const d of index.days) {
    if (!done.has(d.day)) return d.day;
  }
  const last = index.days[index.days.length - 1];
  return last?.day ?? 1;
}

/** Next day id after `day` in seq order, or null at end of plan. */
export function nextDayInSeq(
  index: StudyOrderIndex,
  day: number,
): number | null {
  const cur = index.byDay.get(day);
  if (!cur) return null;
  const next = index.bySeq.get(cur.seq + 1);
  return next?.day ?? null;
}

/** Days to skip in the daily review window (story + light). */
export function skipDaysForReviewWindow(
  index: StudyOrderIndex,
): Set<number> {
  return new Set(
    index.days.filter((d) => d.is_story || d.is_light).map((d) => d.day),
  );
}

/**
 * Last N completed lesson days before current, in seq order (newest first).
 * Skips story and light. Used by the daily review window.
 */
export function completedLessonDaysBeforeCurrent(opts: {
  index: StudyOrderIndex;
  currentDay: number;
  completedDays: number[];
  windowSize?: number;
}): number[] {
  const size = opts.windowSize ?? 3;
  const skip = skipDaysForReviewWindow(opts.index);
  const currentSeq = opts.index.byDay.get(opts.currentDay)?.seq;
  if (currentSeq == null) return [];

  const done = new Set(opts.completedDays);
  const before = opts.index.days
    .filter(
      (d) =>
        d.seq < currentSeq &&
        done.has(d.day) &&
        !skip.has(d.day) &&
        !d.is_test,
    )
    .sort((a, b) => b.seq - a.seq)
    .slice(0, size)
    .map((d) => d.day);
  return before;
}
