import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  allocateAutomaticNewSlots,
  automaticNewAllowedAfterBreak,
  backlogClearedFromDue,
  backlogDueCapForDay,
  baseNewPerDay,
  emptyDailyNewLedger,
  normalizePracticePace,
  recordNewCards,
  remainingNewSlots,
  shrinkNewBudget,
} from '../lib/v2/practice/newCardBudget';

describe('U1 · shared new-card budget', () => {
  it('reads pace defaults and env overrides', () => {
    assert.equal(normalizePracticePace(undefined), 'normal');
    assert.equal(baseNewPerDay('light', {}), 5);
    assert.equal(baseNewPerDay('normal', {}), 10);
    assert.equal(baseNewPerDay('intense', {}), 20);
    assert.equal(
      baseNewPerDay('normal', { NEW_PER_DAY_NORMAL: '9' }),
      9,
    );
  });

  it('normal pace + lesson of 8 + nothing picked → levels_path gets 0', () => {
    const base = baseNewPerDay('normal', {});
    const effective = shrinkNewBudget({
      base,
      dueToday: 10,
      normalDue: 20,
    });
    assert.equal(effective, 10);
    const alloc = allocateAutomaticNewSlots({
      effectiveCap: effective,
      requested: { lesson: 8, intensive: 0, levels_path: 8 },
    });
    assert.equal(alloc.lesson, 8);
    assert.equal(alloc.levels_path, 2);
    assert.equal(alloc.intensive, 0);
  });

  it('no lesson → path adds up to 10', () => {
    const alloc = allocateAutomaticNewSlots({
      effectiveCap: 10,
      requested: { lesson: 0, intensive: 0, levels_path: 20 },
    });
    assert.equal(alloc.levels_path, 10);
  });

  it('due at 1.6× normal → half; at 2.1× → 0', () => {
    const base = 10;
    const normalDue = 20;
    assert.equal(
      shrinkNewBudget({ base, dueToday: 32, normalDue }),
      5,
    );
    assert.equal(
      shrinkNewBudget({ base, dueToday: 42, normalDue }),
      0,
    );
  });

  it('learner_picked is counted first and never blocked by shrink', () => {
    const ledger = recordNewCards(
      emptyDailyNewLedger('2026-12-09'),
      'learner_picked',
      20,
    );
    assert.equal(ledger.used_learner_picked, 20);
    assert.equal(ledger.used_automatic, 0);
    assert.equal(
      remainingNewSlots(ledger, 0, 'learner_picked'),
      Number.POSITIVE_INFINITY,
    );
    assert.equal(remainingNewSlots(ledger, 0, 'levels_path'), 0);
  });

  it('after 4 days away: no automatic until backlog cleared', () => {
    assert.equal(
      automaticNewAllowedAfterBreak({
        daysAway: 4,
        backlogCleared: false,
      }),
      false,
    );
    assert.equal(
      automaticNewAllowedAfterBreak({
        daysAway: 4,
        backlogCleared: true,
      }),
      true,
    );
    assert.equal(
      automaticNewAllowedAfterBreak({
        daysAway: 2,
        backlogCleared: false,
      }),
      true,
    );
  });

  it('work deck (intensive) never exceeds its share of one budget', () => {
    const alloc = allocateAutomaticNewSlots({
      effectiveCap: 8,
      requested: {
        lesson: 2,
        intensive: 20,
        levels_path: 20,
      },
    });
    assert.equal(alloc.lesson, 2);
    assert.equal(alloc.intensive, 6);
    assert.equal(alloc.levels_path, 0);
    assert.equal(
      alloc.lesson + alloc.intensive + alloc.levels_path,
      8,
    );
  });

  it('backlog spread caps due over ≤3 days', () => {
    assert.equal(
      backlogDueCapForDay({ totalBacklog: 30, spreadDayIndex: 0 }),
      10,
    );
    assert.equal(
      backlogDueCapForDay({ totalBacklog: 30, spreadDayIndex: 2 }),
      10,
    );
  });

  it('backlog cleared when due drops under 1.5× normal after break', () => {
    assert.equal(
      backlogClearedFromDue({ daysAway: 4, dueToday: 25, normalDue: 20 }),
      true,
    );
    assert.equal(
      backlogClearedFromDue({ daysAway: 4, dueToday: 40, normalDue: 20 }),
      false,
    );
  });

  it('records automatic usage on the ledger', () => {
    let ledger = emptyDailyNewLedger('2026-12-09');
    ledger = recordNewCards(ledger, 'levels_path', 3);
    ledger = recordNewCards(ledger, 'lesson', 2);
    assert.equal(ledger.used_automatic, 5);
    assert.equal(ledger.by_source.levels_path, 3);
    assert.equal(ledger.by_source.lesson, 2);
    assert.equal(remainingNewSlots(ledger, 8, 'intensive'), 3);
  });
});
