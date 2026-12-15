import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CoreItem } from '../lib/v2/generation/lesson/coreItems';
import {
  buildWeekProgress,
  buildWeeksSummaryBlock,
  countableItemsByIntroducedDay,
  countItemsProgress,
  isItemMastered,
  isItemStudied,
  isWeekCountableCoreItem,
  weekReviewOpensAfter,
} from '../lib/v2/progress/weekCounts';
import { weeksFromPlan } from '../lib/v2/progress/weeks';

function word(id: string, tl = 'casa'): CoreItem {
  return {
    id,
    kind: 'word',
    tl,
    eg: 'بيت',
    priority: 'useful',
  };
}

describe('weekCounts · studied / mastered', () => {
  it('stage 1 is not studied', () => {
    assert.equal(isItemStudied(1), false);
  });

  it('stage 2 is studied', () => {
    assert.equal(isItemStudied(2), true);
  });

  it('produce item at stage 4 is mastered', () => {
    assert.equal(
      isItemMastered({
        stage: 4,
        stage_at: '2026-01-01',
        target: 'produce',
        todayLocalDate: '2026-01-02',
      }),
      true,
    );
    assert.equal(
      isItemMastered({
        stage: 3,
        stage_at: '2026-01-01',
        target: 'produce',
        todayLocalDate: '2026-02-01',
      }),
      false,
    );
  });

  it('understand item learned per 17 §8.3 is mastered', () => {
    assert.equal(
      isItemMastered({
        stage: 2,
        stage_at: '2026-01-01',
        target: 'understand',
        todayLocalDate: '2026-01-22',
      }),
      true,
    );
    assert.equal(
      isItemMastered({
        stage: 2,
        stage_at: '2026-01-01',
        target: 'understand',
        todayLocalDate: '2026-01-20',
      }),
      false,
    );
  });

  it('custom and level-deck words are never counted', () => {
    assert.equal(
      isWeekCountableCoreItem(word('ugc.pt-PT.casa.noun')),
      false,
    );
    assert.equal(isWeekCountableCoreItem(word('level.a1.casa')), false);
    assert.equal(isWeekCountableCoreItem(word('vocab.foo')), false);
    assert.equal(isWeekCountableCoreItem(word('word.casa')), true);
    assert.equal(
      isWeekCountableCoreItem({
        id: 'pattern.ser',
        kind: 'pattern',
        tl: 'ser',
        eg: '',
        priority: 'essential',
      }),
      false,
    );
  });

  it('mastered ≤ studied ≤ total', () => {
    const ids = ['word.a', 'word.b', 'word.c'];
    const state = new Map([
      ['word.a', { item_id: 'word.a', stage: 4, stage_at: '2026-01-01' }],
      ['word.b', { item_id: 'word.b', stage: 2, stage_at: '2026-01-01' }],
      ['word.c', { item_id: 'word.c', stage: 1, stage_at: null }],
    ]);
    const counts = countItemsProgress(ids, state, {}, '2026-02-01');
    assert.equal(counts.total, 3);
    assert.equal(counts.studied, 2);
    assert.equal(counts.mastered, 1);
    assert.ok(counts.mastered <= counts.studied);
    assert.ok(counts.studied <= counts.total);
  });
});

describe('weekCounts · summary block', () => {
  const planDays = Array.from({ length: 14 }, (_, i) => ({
    day: i + 1,
    is_story: i + 1 === 7 || i + 1 === 14,
  }));
  const weeks = weeksFromPlan(planDays);

  it('builds current / past / next week without answer-log fields', () => {
    const coreDays = [
      {
        day: 1,
        is_story: false,
        core_items: [word('word.ola'), word('word.casa')],
      },
      { day: 7, is_story: true, core_items: [] },
      {
        day: 8,
        is_story: false,
        core_items: [word('word.pao')],
      },
      { day: 14, is_story: true, core_items: [] },
    ];
    const itemsByDay = countableItemsByIntroducedDay(coreDays);
    const stateById = new Map([
      ['word.ola', { item_id: 'word.ola', stage: 2, stage_at: '2026-01-01' }],
      ['word.casa', { item_id: 'word.casa', stage: 1, stage_at: null }],
      ['word.pao', { item_id: 'word.pao', stage: 4, stage_at: '2026-01-10' }],
    ]);
    const dayMeta = planDays.map((d) => ({
      day: d.day,
      title_tl: `Title ${d.day}`,
      title_ar: `عنوان ${d.day}`,
      is_story: d.is_story,
      learner_status:
        d.day <= 8 ? ('completed' as const) : ('locked' as const),
    }));

    const block = buildWeeksSummaryBlock({
      weeks,
      currentDay: 9,
      dayMeta,
      itemsByDay,
      stateById,
      todayLocalDate: '2026-02-01',
      completedDays: [1, 2, 3, 4, 5, 6, 7, 8],
    });

    assert.equal(block.current_week?.number, 2);
    assert.ok(block.weeks.length >= 2);
    const w1 = block.weeks.find((w) => w.number === 1)!;
    assert.equal(w1.total, 2);
    assert.equal(w1.studied, 1);
    assert.equal(w1.mastered, 0);
    assert.ok(w1.mastered <= w1.studied && w1.studied <= w1.total);
    // Story days have no cards in deck totals.
    const story = w1.days.find((d) => d.day === 7)!;
    assert.equal(story.is_story, true);
    assert.equal(story.deck_total, 0);
    assert.ok(block.next_week == null || block.next_week.number === 3);
  });

  it('week review unlocks after last lesson day before story', () => {
    const w1 = weeks[0]!;
    const closed = weekReviewOpensAfter(w1, [1, 2, 3, 4, 5, 6]);
    assert.equal(closed.open, true);
    assert.equal(closed.opens_after_day, 6);
    const early = weekReviewOpensAfter(w1, [1, 2, 3]);
    assert.equal(early.open, false);
  });

  it('deck_id is day:N', () => {
    const w1 = weeks[0]!;
    const progress = buildWeekProgress({
      week: w1,
      dayMeta: w1.days.map((day) => ({
        day,
        title_tl: 'T',
        title_ar: 'ع',
        is_story: day === 7,
        learner_status: 'available',
      })),
      itemsByDay: new Map([[1, ['word.a']]]),
      stateById: new Map(),
      todayLocalDate: '2026-01-01',
    });
    assert.equal(progress.days[0]!.deck_id, 'day:1');
  });
});
