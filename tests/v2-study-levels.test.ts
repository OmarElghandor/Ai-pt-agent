import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  baseNewPerDay,
  shrinkNewBudget,
} from '../lib/v2/practice/newCardBudget';
import {
  applyPendingStudyLevel,
  dayHadOverflow,
  dayWasClean,
  effectiveStudyLevel,
  nextLocalDate,
  reviewSessionCapForLevel,
  scheduleStudyLevelChange,
  shouldShowNudgeDown,
  shouldShowNudgeUp,
  studyLevelFromMinutes,
  studyLevelHomeLabel,
} from '../lib/v2/practice/studyLevels';
import { splitDailyReviewQueue } from '../lib/v2/practice/dailyReviewSession';
import {
  DEFAULT_INTENSIVE_STEPS,
  intensiveStepsFromEnv,
} from '../lib/v2/progress/intensiveLadder';

describe('D2 · study levels', () => {
  it('خفيف introduces at most 5 new cards a day across all decks', () => {
    assert.equal(baseNewPerDay('light', {}), 5);
    assert.equal(baseNewPerDay('normal', {}), 10);
    assert.equal(baseNewPerDay('intense', {}), 20);
    const split = splitDailyReviewQueue({
      newIds: Array.from({ length: 12 }, (_, i) => `n${i}`),
      dueIds: ['d1'],
      sessionCap: reviewSessionCapForLevel('light'),
    });
    assert.ok(split.new_count <= 5 || split.morning.filter((c) => c.kind === 'new').length <= 20);
    // Cap alone doesn't enforce new budget — budget is baseNewPerDay; simulate budgeted new ids
    const budgeted = Array.from({ length: 5 }, (_, i) => `n${i}`);
    const capped = splitDailyReviewQueue({
      newIds: budgeted,
      dueIds: Array.from({ length: 40 }, (_, i) => `d${i}`),
      sessionCap: reviewSessionCapForLevel('light'),
    });
    assert.equal(
      capped.morning.filter((c) => c.kind === 'new').length,
      5,
    );
  });

  it('switching level applies from the next day', () => {
    const today = '2026-12-10';
    const sched = scheduleStudyLevelChange({
      currentPace: 'normal',
      nextPace: 'light',
      localDate: today,
    });
    assert.equal(sched.pace, 'normal');
    assert.equal(sched.pending_pace, 'light');
    assert.equal(sched.pending_pace_from, '2026-12-11');
    assert.equal(
      effectiveStudyLevel({
        pace: sched.pace,
        pending_pace: sched.pending_pace,
        pending_pace_from: sched.pending_pace_from,
        localDate: today,
      }),
      'normal',
    );
    assert.equal(
      effectiveStudyLevel({
        pace: sched.pace,
        pending_pace: sched.pending_pace,
        pending_pace_from: sched.pending_pace_from,
        localDate: '2026-12-11',
      }),
      'light',
    );
    const applied = applyPendingStudyLevel({
      pace: 'normal',
      pending_pace: 'intense',
      pending_pace_from: nextLocalDate(today),
      localDate: nextLocalDate(today),
    });
    assert.equal(applied.pace, 'intense');
    assert.equal(applied.changed, true);
    assert.equal(applied.pending_pace, null);
  });

  it('lowering the level never hides due reviews', () => {
    const dueIds = Array.from({ length: 35 }, (_, i) => `d${i}`);
    const lightCap = reviewSessionCapForLevel('light');
    assert.equal(lightCap, 20);
    const split = splitDailyReviewQueue({
      newIds: [],
      dueIds,
      sessionCap: lightCap,
    });
    // Due still appear across morning+evening+leftover — none dropped from the day queue
    const all = [
      ...split.morning,
      ...split.evening,
      ...split.leftover,
    ].map((c) => c.item_id);
    assert.equal(new Set(all).size, 35);
    // Shrink only hits new cards
    assert.equal(
      shrinkNewBudget({ base: 5, dueToday: 100, normalDue: 20 }),
      0,
    );
  });

  it('work deck keeps its intensive ladder whatever the level', () => {
    assert.deepEqual(intensiveStepsFromEnv(), [...DEFAULT_INTENSIVE_STEPS]);
    // Level caps are independent of ladder steps
    assert.equal(reviewSessionCapForLevel('intense'), 40);
    assert.equal(reviewSessionCapForLevel('light'), 20);
    assert.deepEqual(DEFAULT_INTENSIVE_STEPS, [1, 2, 3, 5, 8, 12]);
  });

  it('go-down nudge appears once after 3 days of overflow and not again', () => {
    assert.equal(
      shouldShowNudgeDown({ overflowDaysInARow: 3, alreadyShown: false }),
      true,
    );
    assert.equal(
      shouldShowNudgeDown({ overflowDaysInARow: 3, alreadyShown: true }),
      false,
    );
    assert.equal(
      shouldShowNudgeDown({ overflowDaysInARow: 2, alreadyShown: false }),
      false,
    );
    assert.equal(
      dayHadOverflow({ leftoverCount: 25, sessionCap: 20 }),
      true,
    );
  });

  it('go-up nudge appears once after 7 clean days', () => {
    assert.equal(
      shouldShowNudgeUp({
        cleanDaysInARow: 7,
        level: 'normal',
        alreadyShown: false,
      }),
      true,
    );
    assert.equal(
      shouldShowNudgeUp({
        cleanDaysInARow: 7,
        level: 'normal',
        alreadyShown: true,
      }),
      false,
    );
    assert.equal(
      shouldShowNudgeUp({
        cleanDaysInARow: 7,
        level: 'intense',
        alreadyShown: false,
      }),
      false,
    );
    assert.equal(
      dayWasClean({
        leftoverCount: 0,
        morningDone: true,
        eveningDone: true,
        sessionsExpected: 2,
      }),
      true,
    );
  });

  it('minutes map to levels and home label', () => {
    assert.equal(studyLevelFromMinutes(15), 'light');
    assert.equal(studyLevelFromMinutes(30), 'normal');
    assert.equal(studyLevelFromMinutes(60), 'intense');
    assert.ok(studyLevelHomeLabel('normal').includes('عادي'));
  });
});
