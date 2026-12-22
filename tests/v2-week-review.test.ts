import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildWeekPracticeWindow,
  WEEK_REVIEW_MINUTES,
  PHASE1_STORY_DAYS,
} from '../lib/v2/practice/window';
import { weeksFromPlan } from '../lib/v2/progress/weeks';
import {
  lastLessonDayBeforeStory,
  weekReviewOpensAfter,
} from '../lib/v2/progress/weekCounts';

describe('week review · window', () => {
  it('covers only the week lesson days (no story days)', () => {
    const weeks = weeksFromPlan(
      Array.from({ length: 23 }, (_, i) => ({
        day: i + 1,
        is_story: [7, 16, 23].includes(i + 1),
      })),
    );
    const w3 = weeks[2]!;
    const window = buildWeekPracticeWindow({
      weekDays: w3.days,
      storyDays: PHASE1_STORY_DAYS,
    });
    const days = window.map((x) => x.day).sort((a, b) => a - b);
    assert.deepEqual(days, [17, 18, 19, 20, 21, 22]);
    assert.ok(!days.includes(23));
    assert.equal(WEEK_REVIEW_MINUTES, 15);
  });

  it('is not offered before the week last lesson day is completed', () => {
    const weeks = weeksFromPlan(
      Array.from({ length: 23 }, (_, i) => ({
        day: i + 1,
        is_story: [7, 16, 23].includes(i + 1),
      })),
    );
    const w3 = weeks[2]!;
    assert.equal(lastLessonDayBeforeStory(w3), 22);
    assert.equal(weekReviewOpensAfter(w3, [17, 18, 19, 20, 21]).open, false);
    assert.equal(weekReviewOpensAfter(w3, [17, 18, 19, 20, 21, 22]).open, true);
  });

  it('never blocks the next day from opening (gate is independent)', () => {
    // Unlock of Dia 23 is scheduleNextDay — weekly review only gates its own tile.
    const weeks = weeksFromPlan(
      Array.from({ length: 23 }, (_, i) => ({
        day: i + 1,
        is_story: [7, 16, 23].includes(i + 1),
      })),
    );
    const w3 = weeks[2]!;
    const gate = weekReviewOpensAfter(w3, [22]);
    assert.equal(gate.open, true);
    // Story day 23 is still a normal curriculum day; review does not list it as locked.
    assert.ok(w3.days.includes(23));
  });
});
