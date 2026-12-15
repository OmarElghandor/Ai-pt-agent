import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2LessonProgressModel } from '@/lib/v2/mongo/models';
import {
  currentDayFromCompletedBySeq,
  loadStudyOrder,
} from '@/lib/v2/progress/studyOrder';

export const DEFAULT_TARGET_LANG = 'pt-PT';

/** `?day=` seed override. Absent or invalid → null (use the learner's day). */
export function dayOverrideFromSearch(raw: string | null | undefined): number | null {
  if (raw == null || raw.trim() === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return null;
  return Math.floor(n);
}

/**
 * Current day = first day in **seq** order that is not completed (23 §2 / 16 §3).
 * Falls back to smallest missing positive integer when no study order is passed.
 */
export function currentDayFromCompleted(
  completedDays: number[],
  studyOrder = loadStudyOrder(),
): number {
  if (studyOrder.days.length) {
    return currentDayFromCompletedBySeq(completedDays, studyOrder);
  }
  const set = new Set(
    completedDays
      .filter((d) => Number.isFinite(d) && d >= 1)
      .map((d) => Math.floor(d)),
  );
  let day = 1;
  while (set.has(day)) day += 1;
  return day;
}

/**
 * Learner's current day from v2_lesson_progress (16 §3).
 * Filtered by target_lang so multi-lang docs don't skew the window.
 */
export async function learnerCurrentDay(
  userId: string,
  targetLang: string = DEFAULT_TARGET_LANG,
): Promise<number> {
  if (!mongoConfigured()) return 1;
  await connectMongo();
  const completed = await V2LessonProgressModel()
    .find({
      user_id: userId,
      target_lang: targetLang,
      status: 'completed',
    })
    .select('day')
    .lean();
  return currentDayFromCompleted(
    completed.map((d) => Number(d.day)),
    loadStudyOrder(targetLang),
  );
}

export async function resolveLearnerDay(
  userId: string,
  override: number | null,
  targetLang: string = DEFAULT_TARGET_LANG,
): Promise<number> {
  if (override != null) return override;
  return learnerCurrentDay(userId, targetLang);
}
