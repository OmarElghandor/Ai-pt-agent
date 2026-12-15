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

  it('phase 1 has seq 1–63 including light day 221', () => {
    assert.equal(order.days.length, 63);
    assert.equal(order.byDay.get(1)?.seq, 1);
    assert.equal(order.byDay.get(221)?.seq, 28);
    assert.equal(order.byDay.get(221)?.is_light, true);
    assert.equal(order.byDay.get(28)?.seq, 29);
    assert.equal(order.byDay.get(31)?.seq, 32);
    assert.equal(order.byDay.get(31)?.is_story, true);
    assert.equal(order.byDay.get(62)?.seq, 63);
    assert.equal(order.byDay.get(62)?.is_test, true);
  });

  it('light day 221 sits between day 27 and day 28', () => {
    assert.equal(nextDayInSeq(order, 27), 221);
    assert.equal(nextDayInSeq(order, 221), 28);
    assert.equal(nextDayInSeq(order, 30), 31);
  });

  it('test day is last', () => {
    const last = order.days[order.days.length - 1]!;
    assert.equal(last.day, 62);
    assert.equal(last.seq, 63);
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
    assert.ok(w4.lesson_days.includes(24));
    assert.ok(w4.lesson_days.includes(30));
    assert.equal(w4.light_day, 221);
    assert.equal(w4.story_day, 31);
    assert.equal(w4.first_seq, 24);
    assert.equal(w4.last_seq, 32);

    const w5 = weeks.find((w) => w.number === 5)!;
    assert.equal(w5.story_day, 40);
    assert.ok(w5.lesson_days.includes(32));
    assert.ok(w5.lesson_days.includes(39));

    assert.equal(weekOfDay(weeks, 221)?.number, 4);
    assert.equal(weekOfDay(weeks, 31)?.number, 4);
    assert.equal(weekOfDay(weeks, 62)?.number, 8);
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
