/**
 * Log a convo-review attempt via /api/v2/answers (source: convo).
 */
import { randomUUID } from 'node:crypto';
import { recordAnswerLog } from '@/lib/v2/answers/log';
import { localDateString } from '@/lib/v2/progress';
import { V2ErrorModel } from '@/lib/v2/mongo/models';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import type { ScoreError } from '@/lib/v2/answers/score/types';
import type { ConvoReviewTurnResult } from './engine/types';

/**
 * Persist one attempt. Uses a dedicated path that writes answer log with
 * source `convo` (via kind convo_review in payload map, or direct log).
 */
export async function logConvoReviewAnswer(opts: {
  userId: string;
  sessionId: string;
  day: number;
  packVersion: string;
  result: ConvoReviewTurnResult;
  itemIds?: string[];
  timeZone?: string;
  inputMode?: 'spoken' | 'typed';
}): Promise<void> {
  if (!opts.result.is_attempt) return;
  if (!mongoConfigured()) return;
  await connectMongo();

  const at = new Date();
  const local_date = localDateString(at, opts.timeZone ?? 'UTC');
  const answer_id = randomUUID();
  // fits_context: pass for the attempt log, never a miss / weak-spot write
  const verdict =
    opts.result.verdict === 'correct' ||
    opts.result.verdict === 'correct_fixed' ||
    opts.result.verdict === 'fits_context'
      ? opts.result.verdict === 'correct_fixed'
        ? 'correct_fixed'
        : 'correct'
      : 'wrong';

  let error_id: string | undefined;
  if (
    verdict === 'wrong' ||
    (opts.result.verdict === 'correct_fixed' &&
      opts.result.errors.some(
        (e) => e.type !== 'courtesy_missing' && e.type !== 'accent_spelling',
      ))
  ) {
    try {
      const created = await V2ErrorModel().create({
        user_id: opts.userId,
        tool_id: 'convo_review',
        skill: opts.inputMode === 'typed' ? 'writing' : 'speaking',
        category: 'convo',
        scope: opts.result.miss_type ?? 'form',
        wrong: opts.result.learner_answer,
        right:
          opts.result.shown.fix_line ||
          opts.result.shown.given_answer ||
          '',
        at,
        source: 'convo',
        learner_tl: opts.result.learner_answer,
        corrected_tl:
          opts.result.shown.fix_line || opts.result.shown.given_answer || '',
      });
      error_id = String(created._id);
    } catch {
      // non-fatal
    }
  }

  // Direct log with source convo — bypasses legacy rung evaluateConvoRung
  await recordAnswerLog({
    payload: {
      kind: 'convo',
      answer_id,
      day: opts.day,
      item_id: opts.itemIds?.[0] ?? opts.result.beat_id,
      rung: verdict === 'wrong' ? 'assisted' : 'said',
      session_id: opts.sessionId,
      question_id: opts.result.beat_id,
      text: opts.result.learner_answer,
      time_ms: opts.result.ms,
      first_try: opts.result.first_try,
    },
    user_id: opts.userId,
    local_date,
    verdict,
    first_try: opts.result.first_try,
    attempt: opts.result.first_try ? 1 : 2,
    hint_used: Boolean(opts.result.shown.hint_eg),
    error_id,
    session_id: opts.sessionId,
    question_version: opts.packVersion,
    score: opts.result.score,
    score_errors: opts.result.errors as ScoreError[],
    input_mode: opts.inputMode ?? 'typed',
    corrected_tl:
      opts.result.shown.fix_line || opts.result.shown.given_answer,
  });

}
