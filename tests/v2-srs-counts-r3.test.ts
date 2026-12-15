/**
 * 24 §2.4 / R3 — answer-log replay repair.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createItemState } from '../lib/v2/progress';
import {
  compareRepair,
  replayItemStages,
  type ReplayAnswer,
} from '../lib/v2/progress/repairStages';
import { itemProgress } from '../lib/v2/progress/itemProgress';

const LEVEL_ID = 'vocab.levels.food.apple';
const LESSON_ID = 'lesson.word.hello';

function cardEasy(
  itemId: string,
  day: string,
  i: number,
): ReplayAnswer {
  return {
    local_date: day,
    answer_id: `a-${itemId}-${i}`,
    source: 'cards',
    verdict: 'correct',
    first_try: true,
    hint_used: false,
    item_ids: [itemId],
    rating: 'easy',
  };
}

describe('v2 srs counts R3 · replay repair', () => {
  it('replays seeded log to §3 stages; due dates unchanged', () => {
    const preserve = {
      interval: 21,
      dueAt: '2026-12-20T12:00:00.000Z',
      masteryLevel: 'learning' as const,
    };
    const answers: ReplayAnswer[] = [
      cardEasy(LEVEL_ID, '2026-12-01', 1),
      cardEasy(LEVEL_ID, '2026-12-02', 2),
      cardEasy(LEVEL_ID, '2026-12-03', 3),
      cardEasy(LEVEL_ID, '2026-12-04', 4),
      cardEasy(LEVEL_ID, '2026-12-05', 5),
    ];
    const after = replayItemStages({
      user_id: 'u1',
      item_id: LEVEL_ID,
      answers,
      deckOnly: true,
      preserve,
    });
    assert.equal(after.stage, 4);
    assert.equal(after.card.interval, 21);
    assert.equal(after.card.dueAt, preserve.dueAt);
    assert.equal(itemProgress(after, 'produce', '2026-12-15').learned, true);

    const before = createItemState({
      user_id: 'u1',
      item_id: LEVEL_ID,
      introducedDay: 1,
    });
    before.stage = 2;
    before.stage_at = '2026-12-01';
    before.card.interval = 21;
    before.card.dueAt = preserve.dueAt;

    const again = replayItemStages({
      user_id: 'u1',
      item_id: LEVEL_ID,
      answers,
      deckOnly: true,
      preserve,
    });
    const second = compareRepair(after, again);
    assert.equal(second.changed, false);
    assert.equal(second.dueAt_unchanged, true);
    assert.equal(second.interval_unchanged, true);

    const diff = compareRepair(before, after);
    assert.equal(diff.dueAt_unchanged, true);
    assert.equal(diff.interval_unchanged, true);
  });

  it('lesson same-day seen + easy stays stage 1', () => {
    const answers: ReplayAnswer[] = [
      {
        local_date: '2026-12-01',
        answer_id: 'seen-1',
        source: 'lesson',
        verdict: 'correct',
        first_try: true,
        hint_used: false,
        item_ids: [LESSON_ID],
        skill: 'listening',
        lesson_day: 1,
      },
      {
        local_date: '2026-12-01',
        answer_id: 'card-1',
        source: 'cards',
        verdict: 'correct',
        first_try: true,
        hint_used: false,
        item_ids: [LESSON_ID],
        rating: 'easy',
      },
    ];
    const after = replayItemStages({
      user_id: 'u1',
      item_id: LESSON_ID,
      answers,
      deckOnly: false,
      preserve: { interval: 1, dueAt: '2026-12-02T12:00:00.000Z' },
    });
    assert.equal(after.stage, 1);
    assert.equal(after.stage_at, '2026-12-01');
    assert.equal(after.card.interval, 1);
  });

  it('عارفها → stage 3, not learned; schedule preserved', () => {
    const dueAt = '2026-12-22T12:00:00.000Z';
    const after = replayItemStages({
      user_id: 'u1',
      item_id: LEVEL_ID,
      answers: [
        {
          local_date: '2026-12-01',
          answer_id: 'know-1',
          source: 'cards',
          verdict: 'correct',
          first_try: true,
          hint_used: false,
          item_ids: [LEVEL_ID],
          rating: 'know',
        },
      ],
      deckOnly: true,
      preserve: {
        interval: 21,
        dueAt,
        masteryLevel: 'mastered',
        knowCheckDueAt: dueAt,
      },
    });
    assert.equal(after.stage, 3);
    assert.equal(after.card.dueAt, dueAt);
    assert.equal(after.card.interval, 21);
    assert.equal(itemProgress(after, 'produce', '2026-12-15').learned, false);
  });
});
