import { setChatLesson } from '../session';
import { buildReviewBlock, loadLessonBank, planFromBank } from './bank';
import { generateChatLessonPlan } from './plan';
import { mergeTaughtItems } from './advance';
import type { ChatLessonState } from './types';

/**
 * Prefetch the next same-topic block while the learner is on task 3.
 * Prefer the next bank block; else live planner; else review block.
 */
export async function prefetchNextLessonPlan(
  lesson: ChatLessonState,
): Promise<ChatLessonState> {
  if (lesson.pending_next_plan) return lesson;
  if (lesson.step !== 'task3') return lesson;

  let bankId = lesson.bank_topic_id ?? null;
  if (!bankId) {
    bankId =
      loadLessonBank().find((t) => t.topic_eg === lesson.plan.topic_eg)?.id ??
      null;
  }
  if (bankId) {
    const next = planFromBank(bankId, (lesson.block_index ?? 0) + 1);
    if (next) {
      return { ...lesson, pending_next_plan: next, bank_topic_id: bankId };
    }
  }

  const taughtSoFar = mergeTaughtItems(lesson.taught_items, lesson.plan.items);
  const planned = await generateChatLessonPlan({
    topicEg: lesson.plan.topic_eg,
    taughtItems: taughtSoFar,
    learnerText: lesson.plan.topic_eg,
  });
  if (planned.plan) {
    return {
      ...lesson,
      pending_next_plan: planned.plan,
      bank_topic_id: null,
    };
  }

  if (bankId) {
    const review = buildReviewBlock(bankId, taughtSoFar);
    if (review) {
      return {
        ...lesson,
        pending_next_plan: review,
        bank_topic_id: bankId,
      };
    }
  }
  return lesson;
}

/** Fire-and-forget persist of a prefetched plan (best-effort on serverless). */
export function kickPrefetchNextPlan(opts: {
  sessionId: string;
  userId: string;
  lesson: ChatLessonState;
}): void {
  if (opts.lesson.pending_next_plan) return;
  if (opts.lesson.step !== 'task3') return;
  void (async () => {
    try {
      const next = await prefetchNextLessonPlan(opts.lesson);
      if (next.pending_next_plan) {
        await setChatLesson(opts.sessionId, opts.userId, next);
      }
    } catch (err) {
      console.warn('[chat/lesson] prefetch failed', err);
    }
  })();
}
