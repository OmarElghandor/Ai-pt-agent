import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyInSessionRelearn,
  applyIntensiveCardRating,
  graduateAfterIntensive,
  intensiveStepIndex,
  isIntensiveActive,
  mapIntensiveToNormalInterval,
  nextIntensiveInterval,
  DEFAULT_INTENSIVE_STEPS,
} from '../lib/v2/progress/intensiveLadder';
import { createItemState } from '../lib/v2/progress/srs';
import { evaluateAnswer } from '../lib/v2/answers/evaluate';

describe('T3b · intensive ladder steps', () => {
  it('ratings walk 1 → 2 → 3 → 5 → 8 → 12 and never above 12', () => {
    const steps = [...DEFAULT_INTENSIVE_STEPS];
    let interval = 0;
    const walk: number[] = [];
    for (let i = 0; i < 10; i += 1) {
      interval = nextIntensiveInterval(interval, 'easy', steps);
      walk.push(interval);
    }
    assert.deepEqual(walk.slice(0, 6), [1, 2, 3, 5, 8, 12]);
    assert.ok(walk.every((n) => n <= 12));
  });

  it('a miss on step 5 goes back to 1', () => {
    assert.equal(nextIntensiveInterval(5, 'again'), 1);
    assert.equal(intensiveStepIndex(5, [...DEFAULT_INTENSIVE_STEPS]), 3);
  });

  it('hard drops one step', () => {
    assert.equal(nextIntensiveInterval(5, 'hard'), 3);
    assert.equal(nextIntensiveInterval(1, 'hard'), 1);
  });

  it('know skips two steps', () => {
    assert.equal(nextIntensiveInterval(1, 'know'), 3);
    assert.equal(nextIntensiveInterval(3, 'know'), 8);
  });
});

describe('T3b · in-session relearn', () => {
  it('a missed card reappears after ~5 cards, at most twice', () => {
    let remaining = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    let againCounts = new Map<string, number>();
    ({ remaining, againCounts } = applyInSessionRelearn({
      remaining,
      item_id: 'x',
      rating: 'again',
      againCounts,
    }));
    assert.equal(remaining[5], 'x');
    assert.equal(againCounts.get('x'), 1);

    ({ remaining, againCounts } = applyInSessionRelearn({
      remaining: remaining.filter((id) => id !== 'x'),
      item_id: 'x',
      rating: 'again',
      againCounts,
    }));
    assert.equal(againCounts.get('x'), 2);
    assert.ok(remaining.includes('x'));

    const afterThird = applyInSessionRelearn({
      remaining: remaining.filter((id) => id !== 'x'),
      item_id: 'x',
      rating: 'again',
      againCounts,
    });
    assert.equal(afterThird.againCounts.get('x'), 3);
    assert.ok(!afterThird.remaining.includes('x'));
  });

  it('hard comes back once at the end', () => {
    const { remaining } = applyInSessionRelearn({
      remaining: ['a', 'b'],
      item_id: 'h',
      rating: 'hard',
      againCounts: new Map(),
    });
    assert.deepEqual(remaining, ['a', 'b', 'h']);
  });
});

describe('T3b · no graduation + post-date mapping', () => {
  it('no item graduates while intensive (evaluate path)', async () => {
    const state = createItemState({
      user_id: 'u1',
      item_id: 'ugc.pt-PT.apertar.verb',
      introducedDay: 1,
    });
    state.card.interval = 12;
    state.card.dueAt = new Date().toISOString();
    state.usedCorrectlyIn = ['s1', 's2', 's3'];

    const verdict = await evaluateAnswer(
      {
        kind: 'card_review',
        answer_id: 'a1',
        day: 1,
        item_id: state.item_id,
        rating: 'easy',
        deck_id: 'official:work',
      },
      {
        user_id: 'u1',
        localDate: '2026-12-06',
        itemState: state,
        intensiveActive: true,
        intensiveSteps: [...DEFAULT_INTENSIVE_STEPS],
      },
    );
    assert.equal(verdict.item_state?.card.masteryLevel, 'learning');
    assert.ok((verdict.item_state?.card.interval ?? 0) <= 12);
  });

  it('the day after the end date a 12-day item continues at 14', () => {
    assert.equal(mapIntensiveToNormalInterval(12), 14);
    const state = createItemState({
      user_id: 'u1',
      item_id: 'x',
      introducedDay: 1,
    });
    state.card.interval = 12;
    state.usedCorrectlyIn = ['a', 'b'];
    const next = graduateAfterIntensive(state);
    assert.equal(next.card.interval, 14);
  });

  it('isIntensiveActive respects the end date', () => {
    assert.equal(
      isIntensiveActive(
        { ladder: 'intensive', intensive_until: '2027-01-18' },
        new Date('2027-01-17T12:00:00Z'),
      ),
      true,
    );
    assert.equal(
      isIntensiveActive(
        { ladder: 'intensive', intensive_until: '2027-01-18' },
        new Date('2027-01-19T12:00:00Z'),
      ),
      false,
    );
  });

  it('applyIntensiveCardRating never marks mastered', () => {
    let card = createItemState({
      user_id: 'u',
      item_id: 'i',
      introducedDay: 1,
    }).card;
    for (let i = 0; i < 8; i += 1) {
      card = applyIntensiveCardRating(card, 'easy');
    }
    assert.equal(card.masteryLevel, 'learning');
    assert.equal(card.interval, 12);
  });
});
