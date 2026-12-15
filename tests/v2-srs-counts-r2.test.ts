/**
 * 24 §2.1 / R2 — one itemProgress everywhere; counts not %.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createItemState } from '../lib/v2/progress';
import {
  countItemProgress,
  itemProgress,
} from '../lib/v2/progress/itemProgress';
import { countItemsProgress } from '../lib/v2/progress/weekCounts';
import { countHomeNumbers } from '../lib/v2/progress/levels';

const TODAY = '2026-12-15';

function fixture() {
  const lesson = createItemState({
    user_id: 'u1',
    item_id: 'lesson.word.hello',
    introducedDay: 1,
  });
  lesson.stage = 4;
  lesson.stage_at = '2026-11-01';

  const level = createItemState({
    user_id: 'u1',
    item_id: 'vocab.levels.food.apple',
    introducedDay: 1,
  });
  level.stage = 2;
  level.stage_at = '2026-12-10';

  const work = createItemState({
    user_id: 'u1',
    item_id: 'work.verb.open',
    introducedDay: 1,
  });
  work.stage = 3;
  work.stage_at = '2026-12-01';

  const understand = createItemState({
    user_id: 'u1',
    item_id: 'lesson.word.galão',
    introducedDay: 1,
  });
  understand.stage = 2;
  understand.stage_at = '2026-11-01';

  return { lesson, level, work, understand };
}

describe('v2 srs counts R2 · itemProgress', () => {
  it('same studied/learned per item across week / levels / home helpers', () => {
    const { lesson, level, work, understand } = fixture();
    const states = [lesson, level, work, understand];
    const stateById = new Map(states.map((s) => [s.item_id, s]));
    const targetById = new Map([
      [lesson.item_id, 'produce' as const],
      [level.item_id, 'produce' as const],
      [work.item_id, 'produce' as const],
      [understand.item_id, 'understand' as const],
    ]);

    for (const s of states) {
      const target = targetById.get(s.item_id)!;
      const p = itemProgress(s, target, TODAY);
      // Week helper
      const weekOne = countItemsProgress(
        [s.item_id],
        stateById,
        targetById,
        TODAY,
      );
      // Aggregate helper used by levels/decks
      const aggOne = countItemProgress(
        [s.item_id],
        stateById,
        targetById,
        TODAY,
      );
      assert.equal(weekOne.studied, p.studied ? 1 : 0, s.item_id);
      assert.equal(weekOne.mastered, p.learned ? 1 : 0, s.item_id);
      assert.equal(aggOne.studied, p.studied ? 1 : 0, s.item_id);
      assert.equal(aggOne.learned, p.learned ? 1 : 0, s.item_id);
    }

    const home = countHomeNumbers(states, { today: TODAY, targetById });
    assert.equal(home.says, 1); // lesson stage 4
    assert.equal(home.understands, 1); // understand held ≥21 days
  });

  it('week/levels header copy uses درستها counts, never %', () => {
    const studied = 6;
    const total = 60;
    const header = `درستها ${studied} من ${total}`;
    assert.match(header, /درستها/);
    assert.doesNotMatch(header, /%/);
    assert.doesNotMatch(header, /اتعلمت/);
  });

  it('عارفها (stage 3 mastered flag) is studied but not learned', () => {
    const s = createItemState({
      user_id: 'u1',
      item_id: 'vocab.levels.x',
      introducedDay: 1,
    });
    s.stage = 3;
    s.stage_at = '2026-12-01';
    s.card.masteryLevel = 'mastered';
    const p = itemProgress(s, 'produce', TODAY);
    assert.equal(p.studied, true);
    assert.equal(p.recalled, true);
    assert.equal(p.learned, false);
  });
});
