import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  dayChatHref,
  dayMapHref,
  deckTileHref,
  isDeckTileTappable,
  lockedDeckLabel,
  nextWeekLockedLabel,
  twoFillFractions,
  verbsTabHref,
  weekLessonDaysChip,
} from '../lib/v2/progress/weekHomeUi';

describe('weekHomeUi', () => {
  it('day open hrefs: map stays /day/N, chat is /day/N/chat', () => {
    assert.equal(dayMapHref(8), '/day/8');
    assert.equal(dayChatHref(8), '/day/8/chat');
  });

  it('locked day tile is not tappable and shows يفتح Dia N', () => {
    assert.equal(isDeckTileTappable('locked'), false);
    assert.equal(isDeckTileTappable('open'), true);
    assert.equal(isDeckTileTappable('completed'), true);
    assert.equal(lockedDeckLabel(12), 'يفتح Dia 12');
  });

  it('tile href opens existing situation deck screen', () => {
    assert.equal(deckTileHref('day:3'), '/cards/deck/day%3A3');
  });

  it('no percentage in two-fill fractions helper (ratios only)', () => {
    const f = twoFillFractions({ total: 10, studied: 4, mastered: 1 });
    assert.equal(f.mastered, 0.1);
    assert.equal(f.studiedOnly, 0.3);
    // Helper returns ratios for the bar — callers must not show "%".
    assert.ok(!JSON.stringify(f).includes('%'));
  });

  it('week lesson-days chip uses Eastern digits (٦ أيام)', () => {
    assert.equal(weekLessonDaysChip(6), '٦ أيام');
    assert.equal(weekLessonDaysChip(5), '٥ أيام');
  });

  it('next week locked label uses seq', () => {
    assert.equal(
      nextWeekLockedLabel({ number: 4, opens_after_seq: 21 }),
      'الأسبوع 4 · بيفتح بعد Dia 21',
    );
  });

  it('verbs tile opens الأفعال tab unfiltered', () => {
    assert.equal(verbsTabHref(), '/cards?tab=verbs');
  });
});
