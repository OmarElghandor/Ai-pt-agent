/**
 * RL1 · Session rules (25 §3)
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  advanceDeckSessionQueue,
  DECK_SESSION_RELEARN,
  MAX_SHOWS_PER_CARD,
  requeueFailedSaveCard,
  WORK_INTENSIVE_RELEARN,
} from '../lib/v2/decks/sessionEnd';

function drainUntil(
  remaining: string[],
  target: string,
  againCounts: Map<string, number>,
  showCounts: Map<string, number>,
  plan = DECK_SESSION_RELEARN,
): {
  remaining: string[];
  againCounts: Map<string, number>;
  showCounts: Map<string, number>;
} {
  let rem = remaining;
  let again = againCounts;
  let shows = showCounts;
  while (rem[0] !== target && rem.length > 0) {
    const id = rem[0]!;
    const next = advanceDeckSessionQueue({
      queue: rem,
      item_id: id,
      rating: 'easy',
      againCounts: again,
      showCounts: shows,
      plan,
    });
    rem = next.remaining;
    again = next.againCounts;
    shows = next.showCounts;
  }
  return { remaining: rem, againCounts: again, showCounts: shows };
}

describe('RL1 · §3 session leave / requeue', () => {
  it('«متوسط» (hard) and «سهل» leave the session', () => {
    let remaining = ['a', 'b', 'c'];
    let againCounts = new Map<string, number>();
    let showCounts = new Map<string, number>();

    let next = advanceDeckSessionQueue({
      queue: remaining,
      item_id: 'a',
      rating: 'hard',
      againCounts,
      showCounts,
      plan: DECK_SESSION_RELEARN,
    });
    remaining = next.remaining;
    againCounts = next.againCounts;
    showCounts = next.showCounts;
    assert.ok(!remaining.includes('a'), 'متوسط leaves');

    next = advanceDeckSessionQueue({
      queue: remaining,
      item_id: 'b',
      rating: 'easy',
      againCounts,
      showCounts,
      plan: DECK_SESSION_RELEARN,
    });
    remaining = next.remaining;
    assert.ok(!remaining.includes('b'), 'سهل leaves');
    assert.deepEqual(remaining, ['c']);
  });

  it('«صعب» comes back once, then leaves', () => {
    let remaining = ['x', 'a', 'b', 'c', 'd', 'e', 'f'];
    let againCounts = new Map<string, number>();
    let showCounts = new Map<string, number>();
    const shown: string[] = [];

    shown.push('x');
    let next = advanceDeckSessionQueue({
      queue: remaining,
      item_id: 'x',
      rating: 'again',
      againCounts,
      showCounts,
      plan: DECK_SESSION_RELEARN,
    });
    remaining = next.remaining;
    againCounts = next.againCounts;
    showCounts = next.showCounts;
    assert.ok(remaining.includes('x'));

    ({ remaining, againCounts, showCounts } = drainUntil(
      remaining,
      'x',
      againCounts,
      showCounts,
    ));

    shown.push('x');
    next = advanceDeckSessionQueue({
      queue: remaining,
      item_id: 'x',
      rating: 'again',
      againCounts,
      showCounts,
      plan: DECK_SESSION_RELEARN,
    });
    remaining = next.remaining;
    assert.ok(!remaining.includes('x'));
    assert.equal(shown.filter((id) => id === 'x').length, 2);
  });

  it('no card shows more than 3 times', () => {
    let remaining = ['x'];
    let againCounts = new Map<string, number>();
    let showCounts = new Map<string, number>();
    // Force requeues via intensive plan then hit max shows
    for (let i = 0; i < 5; i += 1) {
      if (remaining[0] !== 'x') break;
      const next = advanceDeckSessionQueue({
        queue: remaining,
        item_id: 'x',
        rating: 'again',
        againCounts,
        showCounts,
        plan: WORK_INTENSIVE_RELEARN,
      });
      remaining = next.remaining.includes('x')
        ? ['x', ...next.remaining.filter((id) => id !== 'x')]
        : next.remaining;
      againCounts = next.againCounts;
      showCounts = next.showCounts;
    }
    assert.ok((showCounts.get('x') ?? 0) <= MAX_SHOWS_PER_CARD);
  });

  it('with hint open, «متوسط» leaves (same as any متوسط)', () => {
    // Hint only gates easy/know in the UI; advance treats hard the same.
    const next = advanceDeckSessionQueue({
      queue: ['h', 'a', 'b'],
      item_id: 'h',
      rating: 'hard',
      againCounts: new Map(),
      showCounts: new Map(),
      plan: DECK_SESSION_RELEARN,
    });
    assert.ok(!next.remaining.includes('h'));
  });

  it('failed save after 3 further ratings puts back only the failed card', () => {
    let remaining = ['fail', 'a', 'b', 'c', 'd'];
    let againCounts = new Map<string, number>();
    let showCounts = new Map<string, number>();

    // Optimistic advance for fail (easy → leaves)
    let next = advanceDeckSessionQueue({
      queue: remaining,
      item_id: 'fail',
      rating: 'easy',
      againCounts,
      showCounts,
      plan: DECK_SESSION_RELEARN,
    });
    remaining = next.remaining;
    againCounts = next.againCounts;
    showCounts = next.showCounts;
    assert.deepEqual(remaining, ['a', 'b', 'c', 'd']);

    // Three further successful ratings
    for (const id of ['a', 'b', 'c'] as const) {
      next = advanceDeckSessionQueue({
        queue: remaining,
        item_id: id,
        rating: 'easy',
        againCounts,
        showCounts,
        plan: DECK_SESSION_RELEARN,
      });
      remaining = next.remaining;
      againCounts = next.againCounts;
      showCounts = next.showCounts;
    }
    assert.deepEqual(remaining, ['d']);

    // Failed save for «fail» only — append to current queue
    remaining = requeueFailedSaveCard(remaining, 'fail');
    assert.deepEqual(remaining, ['d', 'fail']);
    assert.ok(!remaining.includes('a'));
    assert.ok(!remaining.includes('b'));
    assert.ok(!remaining.includes('c'));
  });

  it('layer A intensive: «متوسط» once at end; «صعب» at most twice', () => {
    let next = advanceDeckSessionQueue({
      queue: ['h', 'a', 'b'],
      item_id: 'h',
      rating: 'hard',
      againCounts: new Map(),
      showCounts: new Map(),
      plan: WORK_INTENSIVE_RELEARN,
    });
    assert.equal(next.remaining[next.remaining.length - 1], 'h');

    let remaining = ['x', 'a', 'b', 'c', 'd', 'e', 'f'];
    let againCounts = new Map<string, number>();
    let showCounts = new Map<string, number>();
    next = advanceDeckSessionQueue({
      queue: remaining,
      item_id: 'x',
      rating: 'again',
      againCounts,
      showCounts,
      plan: WORK_INTENSIVE_RELEARN,
    });
    remaining = next.remaining;
    againCounts = next.againCounts;
    showCounts = next.showCounts;
    assert.ok(remaining.includes('x'));

    ({ remaining, againCounts, showCounts } = drainUntil(
      remaining,
      'x',
      againCounts,
      showCounts,
      WORK_INTENSIVE_RELEARN,
    ));
    next = advanceDeckSessionQueue({
      queue: remaining,
      item_id: 'x',
      rating: 'again',
      againCounts,
      showCounts,
      plan: WORK_INTENSIVE_RELEARN,
    });
    remaining = next.remaining;
    againCounts = next.againCounts;
    showCounts = next.showCounts;
    assert.ok(remaining.includes('x'), 'second صعب still requeues');

    ({ remaining, againCounts, showCounts } = drainUntil(
      remaining,
      'x',
      againCounts,
      showCounts,
      WORK_INTENSIVE_RELEARN,
    ));
    next = advanceDeckSessionQueue({
      queue: remaining,
      item_id: 'x',
      rating: 'again',
      againCounts,
      showCounts,
      plan: WORK_INTENSIVE_RELEARN,
    });
    assert.ok(!next.remaining.includes('x'), 'third صعب leaves');
  });
});
