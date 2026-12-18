/** Pure FIFO helpers for the mobile offline answers queue. */

export type QueuedAnswerLike = {
  id: string;
  path: string;
  body: Record<string, unknown>;
  enqueuedAt: string;
};

/**
 * Apply one flush pass: drop successful heads; keep the failing item and the rest.
 */
export function applyFlushResults(
  queue: QueuedAnswerLike[],
  results: Array<'ok' | 'fail'>,
): QueuedAnswerLike[] {
  const remaining: QueuedAnswerLike[] = [];
  let failed = false;
  for (let i = 0; i < queue.length; i++) {
    const item = queue[i]!;
    if (failed) {
      remaining.push(item);
      continue;
    }
    if (results[i] === 'ok') continue;
    failed = true;
    remaining.push(item);
  }
  return remaining;
}
