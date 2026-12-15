import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resetDaySpecCache } from '../lib/v2/generation/lesson/daySpec';
import { loadPlan } from '../lib/v2/generation/lesson/plan';
import {
  buildPracticeWindow,
} from '../lib/v2/practice/window';
import {
  currentDayFromCompletedBySeq,
  loadStudyOrder,
  nextDayInSeq,
} from '../lib/v2/progress/studyOrder';
import {
  weeksFromPlan,
  weekOfDay,
  type PlanDayForWeeks,
} from '../lib/v2/progress/weeks';

describe('study order · phase 1 seq (23 §2.1)', () => {
  resetDaySpecCache();
  const order = loadStudyOrder();

  it('phase 1 has seq 1–57 including light day 221', () => {
    assert.equal(order.days.length, 57);
    assert.equal(order.byDay.get(1)?.seq, 1);
    assert.equal(order.byDay.get(221)?.seq, 28);
    assert.equal(order.byDay.get(221)?.is_light, true);
    assert.equal(order.byDay.get(28)?.seq, 29);
    assert.equal(order.byDay.get(29)?.seq, 35);
    assert.equal(order.byDay.get(56)?.seq, 57);
    assert.equal(order.byDay.get(56)?.is_test, true);
  });

  it('story 29 unlocks only after day 34 in seq (next after 34 is 29)', () => {
    assert.equal(nextDayInSeq(order, 34), 29);
    assert.equal(nextDayInSeq(order, 27), 221);
    assert.equal(nextDayInSeq(order, 221), 28);
  });

  it('test day is last', () => {
    const last = order.days[order.days.length - 1]!;
    assert.equal(last.day, 56);
    assert.equal(last.seq, 57);
  });

  it('week 4 light day has no story and no items', () => {
    const light = order.byDay.get(221)!;
    assert.equal(light.is_light, true);
    assert.equal(light.is_story, false);
    const plan = loadPlan();
    const row = plan.days.find((d) => d.day === 221)!;
    assert.ok(row.is_light);
    assert.ok(!row.is_story);
  });

  it('current day follows seq, not day id', () => {
    // Completed through day 27 and 221 → next is 28 (seq 29), not smallest missing id
    const cur = currentDayFromCompletedBySeq(
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 221],
      order,
    );
    assert.equal(cur, 28);
  });

  it('review window uses seq order and skips light/story', () => {
    const completed = [22, 23, 24, 25, 26, 27, 221];
    const window = buildPracticeWindow({
      currentDay: 28,
      completedDays: completed,
      studyOrder: order,
    });
    assert.deepEqual(
      window.map((w) => w.day),
      [27, 26, 25],
    );
    assert.ok(!window.some((w) => w.day === 221));
  });
});

describe('weeksFromPlan · rev.2 live plan', () => {
  resetDaySpecCache();

  it('weeks match §2.1', () => {
    const plan = loadPlan();
    const weeks = weeksFromPlan(
      plan.days.map((d) => ({
        day: d.day,
        seq: d.seq,
        week: d.week,
        is_story: !!d.is_story,
        is_light: !!d.is_light,
        is_test: !!d.is_test,
      })),
    );

    const w4 = weeks.find((w) => w.number === 4)!;
    assert.deepEqual(w4.lesson_days, [22, 23, 24, 25, 26, 27]);
    assert.equal(w4.light_day, 221);
    assert.equal(w4.story_day, null);
    assert.equal(w4.lesson_count, 6);
    assert.equal(w4.first_seq, 22);
    assert.equal(w4.last_seq, 28);

    const w5 = weeks.find((w) => w.number === 5)!;
    assert.deepEqual(w5.lesson_days, [28, 30, 31, 32, 33, 34]);
    assert.equal(w5.story_day, 29);
    assert.equal(w5.first_seq, 29);
    assert.equal(w5.last_seq, 35);

    assert.equal(weekOfDay(weeks, 221)?.number, 4);
    assert.equal(weekOfDay(weeks, 29)?.number, 5);
    assert.equal(weekOfDay(weeks, 56)?.number, 9);
  });
});

describe('weeksFromPlan · fixtures without week field', () => {
  it('still closes on story days', () => {
    const plan: PlanDayForWeeks[] = Array.from({ length: 14 }, (_, i) => {
      const day = i + 1;
      return {
        day,
        seq: day,
        is_story: day === 7 || day === 14,
      };
    });
    const weeks = weeksFromPlan(plan);
    assert.equal(weeks[0]!.last, 7);
    assert.equal(weeks[1]!.last, 14);
  });
});
