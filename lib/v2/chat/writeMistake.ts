import type { FreeTextCorrection } from '@/lib/v2/grader';
import { handleAnswerRequest } from '@/lib/v2/answers/handle';
import type { ChatLessonMissType } from '@/lib/v2/chat/lesson/types';
import { randomUUID } from 'node:crypto';

/**
 * Persist a free-chat severity=error correction via /api/v2/answers (chat_mistake).
 * Accent-only corrections are UI-only and must not call this.
 */
export async function writeChatMistake(opts: {
  userId: string;
  sessionId: string;
  day: number;
  learnerText: string;
  correction: FreeTextCorrection;
}): Promise<void> {
  const { correction } = opts;
  if (correction.severity !== 'error' || !correction.main_error) return;

  const type = correction.main_error.type;
  const slash = type.indexOf('/');
  const category = slash >= 0 ? type.slice(0, slash) : 'grammar';
  const scope = slash >= 0 ? type.slice(slash + 1) : type;

  const result = await handleAnswerRequest(
    {
      kind: 'chat_mistake',
      answer_id: randomUUID(),
      day: opts.day,
      session_id: opts.sessionId,
      learner_tl: opts.learnerText,
      corrected_tl: correction.corrected_tl,
      wrong: correction.main_error.from || opts.learnerText,
      right: correction.main_error.to || correction.corrected_tl,
      category,
      scope,
    },
    { userId: opts.userId },
  );
  if (result.status !== 200) {
    console.error('[chat] chat_mistake write failed', result);
  }
}

/**
 * Persist a lesson `gave_answer` miss via /api/v2/answers (chat_mistake).
 * category=lesson, scope=meaning|form.
 */
export async function writeLessonMiss(opts: {
  userId: string;
  sessionId: string;
  day: number;
  learnerText: string;
  givenAnswer: string;
  missType: ChatLessonMissType;
}): Promise<void> {
  const result = await handleAnswerRequest(
    {
      kind: 'chat_mistake',
      answer_id: randomUUID(),
      day: opts.day,
      session_id: opts.sessionId,
      learner_tl: opts.learnerText,
      corrected_tl: opts.givenAnswer,
      wrong: opts.learnerText,
      right: opts.givenAnswer,
      category: 'lesson',
      scope: opts.missType,
    },
    { userId: opts.userId },
  );
  if (result.status !== 200) {
    console.error('[chat] lesson_miss write failed', result);
  }
}
