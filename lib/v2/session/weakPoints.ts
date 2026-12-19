import { randomUUID } from 'node:crypto';
import { handleAnswerRequest } from '@/lib/v2/answers/handle';
import type { NourSession } from './types';

export type WeakPointWriter = (opts: {
  userId: string;
  session: NourSession;
}) => Promise<number>;

export async function writeSessionWeakPoints(opts: {
  userId: string;
  session: NourSession;
}): Promise<number> {
  let written = 0;
  for (const correction of opts.session.corrections) {
    if (correction.severity !== 'error') continue;
    const result = await handleAnswerRequest(
      {
        kind: 'chat_mistake',
        answer_id: randomUUID(),
        day: 1,
        session_id: opts.session.id,
        learner_tl: correction.original,
        corrected_tl: correction.corrected_tl,
        wrong: correction.original,
        right: correction.corrected_tl,
        category: 'grammar',
        scope: 'nour_session',
        source: 'nour_session',
        tool_id: 'nour_session',
      },
      { userId: opts.userId },
    );
    if (result.status === 200) written += 1;
  }
  return written;
}
