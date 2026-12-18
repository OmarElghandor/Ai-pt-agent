import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DECK_SESSION_RELEARN,
  MAX_SHOWS_PER_CARD,
  WORK_INTENSIVE_RELEARN,
  advanceDeckSessionQueue,
  requeueFailedSaveCard,
} from '../../packages/shared/src/decks/sessionQueue.ts';

/** MB7 / 25 §3 — same shared rules the phone session uses. */
describe('MB7 · deck session rules (25 §3)', () => {
  it('سهل / متوسط / عارفها leave; صعب comes back once', () => {
    let q = ['a', 'b', 'c', 'd', 'e', 'f'];
    let again = new Map<string, number>();
    let shows = new Map<string, number>();

    for (const rating of ['easy', 'hard', 'know'] as const) {
      const next = advanceDeckSessionQueue({
        queue: q,
        item_id: q[0]!,
        rating,
        againCounts: again,
        showCounts: shows,
        plan: DECK_SESSION_RELEARN,
      });
      assert.equal(next.remaining.includes(q[0]!), false);
      q = next.remaining;
      again = next.againCounts;
      shows = next.showCounts;
    }

    q = ['x', 'b', 'c', 'd', 'e', 'f'];
    again = new Map();
    shows = new Map();
    let next = advanceDeckSessionQueue({
      queue: q,
      item_id: 'x',
      rating: 'again',
      againCounts: again,
      showCounts: shows,
      plan: DECK_SESSION_RELEARN,
    });
    assert.ok(next.remaining.includes('x'));
    assert.equal(next.remaining[0], 'b');
    // second صعب leaves
    next = advanceDeckSessionQueue({
      queue: ['x', 'z'],
      item_id: 'x',
      rating: 'again',
      againCounts: next.againCounts,
      showCounts: next.showCounts,
      plan: DECK_SESSION_RELEARN,
    });
    assert.equal(next.remaining.includes('x'), false);
  });

  it('never shows a card more than 3 times', () => {
    let remaining = ['a', 'b', 'c', 'd', 'e', 'f'];
    let again = new Map<string, number>();
    let shows = new Map<string, number>();
    let showsOfA = 0;
    for (let i = 0; i < 10 && remaining.includes('a'); i++) {
      if (remaining[0] !== 'a') {
        // rotate until a is head
        remaining = [...remaining.slice(1), remaining[0]!];
        continue;
      }
      showsOfA += 1;
      const next = advanceDeckSessionQueue({
        queue: remaining,
        item_id: 'a',
        rating: 'again',
        againCounts: again,
        showCounts: shows,
        plan: DECK_SESSION_RELEARN,
      });
      remaining = next.remaining;
      again = next.againCounts;
      shows = next.showCounts;
    }
    assert.ok(showsOfA <= MAX_SHOWS_PER_CARD);
    assert.equal(remaining.includes('a'), false);
  });

  it('failed save requeues only that card', () => {
    const q = requeueFailedSaveCard(['b', 'c'], 'a');
    assert.deepEqual(q, ['b', 'c', 'a']);
    assert.deepEqual(requeueFailedSaveCard(['a', 'b'], 'a'), ['a', 'b']);
  });

  it('work intensive plan requeues hard at end', () => {
    const next = advanceDeckSessionQueue({
      queue: ['a', 'b', 'c'],
      item_id: 'a',
      rating: 'hard',
      againCounts: new Map(),
      showCounts: new Map(),
      plan: WORK_INTENSIVE_RELEARN,
    });
    assert.equal(next.remaining[next.remaining.length - 1], 'a');
  });
});
