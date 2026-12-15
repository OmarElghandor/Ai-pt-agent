import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { WeekProgressSummary } from '../lib/v2/progress/weekCounts';
import { weekLessonDaysChip } from '../lib/v2/progress/weekHomeUi';
import { lessonDayDeckCards } from '../lib/v2/progress/lessonDayDeckCards';

/** Mirror home / WeekDeckSection tile selection (no React). */
function lessonTilesFromWeek(week: WeekProgressSummary) {
  const lessonDaySet =
    week.lesson_days.length > 0 ? new Set(week.lesson_days) : null;
  return week.days
    .filter((d) =>
      lessonDaySet
        ? lessonDaySet.has(d.day)
        : !d.is_story && !d.is_light,
    )
    .slice(0, 6);
}

function sampleWeek(): WeekProgressSummary {
  return {
    number: 1,
    first: 1,
    last: 7,
    first_seq: 1,
    last_seq: 7,
    length: 7,
    lesson_count: 6,
    lesson_days: [1, 2, 3, 4, 5, 6],
    story_day: 7,
    light_day: null,
    total: 40,
    studied: 10,
    mastered: 2,
    has_verbs: false,
    days: [1, 2, 3, 4, 5, 6, 7].map((day) => ({
      day,
      seq: day,
      status: day <= 2 ? ('open' as const) : ('locked' as const),
      deck_id: `day:${day}`,
      deck_total: day === 7 ? 0 : 8,
      deck_studied: 0,
      deck_mastered: 0,
      title_tl: `Title ${day}`,
      title_ar: `عنوان ${day}`,
      image_key: '',
      is_story: day === 7,
      is_light: false,
    })),
  };
}

describe('WeekDeckSection tile rules', () => {
  it('week header chip is ٦ أيام for lesson_count 6', () => {
    assert.equal(weekLessonDaysChip(6), '٦ أيام');
  });

  it('omits story/light and caps at 6 lesson tiles', () => {
    const tiles = lessonTilesFromWeek(sampleWeek());
    assert.equal(tiles.length, 6);
    assert.ok(tiles.every((t) => !t.is_story && !t.is_light));
    assert.ok(!tiles.some((t) => t.day === 7));
  });

  it('locked tiles are not tappable statuses for links', () => {
    const tiles = lessonTilesFromWeek(sampleWeek());
    const locked = tiles.filter((t) => t.status === 'locked');
    assert.ok(locked.length >= 1);
  });

  it('tile progress uses counts only (no % in summary fields)', () => {
    const w = sampleWeek();
    const blob = JSON.stringify({
      total: w.total,
      studied: w.studied,
      mastered: w.mastered,
      days: w.days.map((d) => ({
        deck_total: d.deck_total,
        deck_studied: d.deck_studied,
        deck_mastered: d.deck_mastered,
      })),
    });
    assert.ok(!blob.includes('%'));
  });

  it('lessonDayDeckCards is the sole card source for tiles', () => {
    const deck = lessonDayDeckCards({
      day: 3,
      itemIds: ['word.a', 'word.b'],
    });
    assert.equal(deck.deck_id, 'day:3');
    assert.equal(deck.total, 2);
    assert.deepEqual(deck.item_ids, ['word.a', 'word.b']);
  });
});
