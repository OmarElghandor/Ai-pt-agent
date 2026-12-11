/**
 * U3 · Sessions end (21 §6.2.1)
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  shouldShowCustomSessionDone,
  shouldShowDeckSessionIdle,
} from '../components/v2/cards/reviewSessionHelpers';
import { buildRankedSessionQueue } from '../lib/v2/decks/sessionRank';
import {
  advanceDeckSessionQueue,
  dailyReviewSessionDoneLine,
  DECK_SESSION_RELEARN,
  EARLY_REVIEW_RELEARN,
  deckSessionIdleLine,
  deckSessionSummaryTitle,
  isDailyReviewQueueDone,
  MAX_SHOWS_PER_CARD,
  pickEarlyReviewIds,
  runAllCorrectSession,
  summarizeSessionCards,
} from '../lib/v2/decks/sessionEnd';
import { applyCardRating, createItemState } from '../lib/v2/progress/srs';

describe('U3 · deck session ends', () => {
  it('10 new cards all right → exactly 10 shows then done', () => {
    const queue = Array.from({ length: 10 }, (_, i) => `c${i}`);
    const { shown, done } = runAllCorrectSession(queue);
    assert.equal(shown.length, 10);
    assert.deepEqual(shown, queue);
    assert.equal(done, true);
  });

  it('wrong twice → shown 2 times then leaves; never more than 3 shows', () => {
    let remaining = ['x', 'a', 'b', 'c', 'd', 'e', 'f'];
    let againCounts = new Map<string, number>();
    let showCounts = new Map<string, number>();
    const shown: string[] = [];

    // First show of x — wrong → comes back once
    shown.push(remaining[0]!);
    let next = advanceDeckSessionQueue({
      queue: remaining,
      item_id: 'x',
      rating: 'again',
      againCounts,
      showCounts,
      plan: DECK_SESSION_RELEARN,
    });
    remaining = next.remaining;
    againCounts = next.againCounts;
    showCounts = next.showCounts;
    assert.ok(remaining.includes('x'));
    assert.equal(showCounts.get('x'), 1);

    // Drain until x is front again
    while (remaining[0] !== 'x') {
      const id = remaining[0]!;
      shown.push(id);
      next = advanceDeckSessionQueue({
        queue: remaining,
        item_id: id,
        rating: 'easy',
        againCounts,
        showCounts,
        plan: DECK_SESSION_RELEARN,
      });
      remaining = next.remaining;
      againCounts = next.againCounts;
      showCounts = next.showCounts;
    }

    // Second show of x — wrong again → leaves
    shown.push('x');
    next = advanceDeckSessionQueue({
      queue: remaining,
      item_id: 'x',
      rating: 'again',
      againCounts,
      showCounts,
      plan: DECK_SESSION_RELEARN,
    });
    remaining = next.remaining;
    assert.ok(!remaining.includes('x'));
    assert.equal(
      shown.filter((id) => id === 'x').length,
      2,
      'wrong twice → shown 2 times',
    );
    assert.ok(
      (showCounts.get('x') ?? 0) <= MAX_SHOWS_PER_CARD,
      'never more than 3 shows',
    );
  });

  it('second wrong leaves card due tomorrow via SRS again', () => {
    const state = createItemState({
      user_id: 'u1',
      item_id: 'x',
      introducedDay: 1,
    });
    const now = new Date('2026-12-11T12:00:00Z');
    const rated = applyCardRating(state.card, 'again', now);
    assert.equal(rated.dueAt, now.toISOString());
    assert.equal(rated.interval, 0);
    // Same-day skip uses lastCardReviewLocalDate (set by answers path);
    // dueAt=now means it returns in daily review after today.
  });

  it('learned not-due never in normal ranked queue', () => {
    const now = new Date('2026-12-11T12:00:00Z');
    const tomorrow = new Date('2026-12-12T12:00:00Z').toISOString();
    const { ordered } = buildRankedSessionQueue({
      item_ids: ['new1', 'due1', 'learned'],
      stateById: new Map([
        [
          'due1',
          {
            dueAt: new Date('2026-12-10T12:00:00Z').toISOString(),
            consecutiveCorrect: 1,
          },
        ],
        [
          'learned',
          {
            dueAt: tomorrow,
            consecutiveCorrect: 2,
            lastCardReviewLocalDate: '2026-12-09',
          },
        ],
      ]),
      local_date: '2026-12-11',
      now,
      alreadyNewToday: 0,
      newCap: 10,
      dueCap: 40,
    });
    assert.ok(ordered.includes('new1'));
    assert.ok(ordered.includes('due1'));
    assert.ok(!ordered.includes('learned'));
  });

  it('early review picks only learned not-due', () => {
    const now = new Date('2026-12-11T12:00:00Z');
    const tomorrow = new Date('2026-12-12T12:00:00Z').toISOString();
    const ids = pickEarlyReviewIds({
      item_ids: ['unseen', 'due', 'early', 'ratedToday'],
      stateById: new Map([
        ['due', { dueAt: now.toISOString(), hasProgress: true }],
        [
          'early',
          {
            dueAt: tomorrow,
            hasProgress: true,
            lastCardReviewLocalDate: '2026-12-09',
          },
        ],
        [
          'ratedToday',
          {
            dueAt: tomorrow,
            hasProgress: true,
            lastCardReviewLocalDate: '2026-12-11',
          },
        ],
      ]),
      local_date: '2026-12-11',
      now,
    });
    assert.deepEqual(ids, ['early']);
  });

  it('early review: each card once, no requeue', () => {
    let remaining = ['a', 'b', 'c'];
    let againCounts = new Map<string, number>();
    let showCounts = new Map<string, number>();
    const shown: string[] = [];
    while (remaining.length > 0) {
      const id = remaining[0]!;
      shown.push(id);
      const next = advanceDeckSessionQueue({
        queue: remaining,
        item_id: id,
        rating: 'again',
        againCounts,
        showCounts,
        plan: EARLY_REVIEW_RELEARN,
      });
      remaining = next.remaining;
      againCounts = next.againCounts;
      showCounts = next.showCounts;
    }
    assert.deepEqual(shown, ['a', 'b', 'c']);
    assert.equal(shown.length, 3);
  });

  it('finished deck same day → idle copy, not done/summary of zero', () => {
    assert.equal(
      shouldShowDeckSessionIdle({
        cardsLength: 0,
        customDone: false,
        customRated: 0,
        browseOnly: false,
        earlyMode: false,
      }),
      true,
    );
    assert.equal(
      shouldShowCustomSessionDone({
        cardsLength: 0,
        customDone: true,
        customRated: 0,
        queueLength: 0,
      }),
      false,
    );
    assert.match(deckSessionIdleLine('بكرة'), /مفيش حاجة تتذاكر دلوقتي/);
  });

  it('summary title uses deck name', () => {
    assert.equal(deckSessionSummaryTitle('العفش'), 'خلصت «العفش» النهارده');
    assert.deepEqual(
      summarizeSessionCards([
        { item_id: '1', kind: 'new' },
        { item_id: '2', kind: 'due' },
        { item_id: '3', kind: 'new' },
      ]),
      { newCount: 2, reviewCount: 1 },
    );
  });

  it('queue empty after ratings → done screen', () => {
    assert.equal(
      shouldShowCustomSessionDone({
        cardsLength: 10,
        customDone: true,
        customRated: 10,
        queueLength: 0,
      }),
      true,
    );
    assert.equal(
      shouldShowCustomSessionDone({
        cardsLength: 5,
        customDone: false,
        customRated: 5,
        queueLength: 0,
      }),
      true,
    );
  });
});

describe('U3 · daily review ends', () => {
  it('empty remaining playable queue → session done', () => {
    assert.equal(
      isDailyReviewQueueDone({ remainingUnrated: 0, totalPlayable: 8 }),
      true,
    );
    assert.equal(
      isDailyReviewQueueDone({ remainingUnrated: 2, totalPlayable: 8 }),
      false,
    );
    assert.equal(
      isDailyReviewQueueDone({ remainingUnrated: 0, totalPlayable: 0 }),
      false,
    );
    assert.match(dailyReviewSessionDoneLine(), /خلصت مراجعة النهارده/);
  });
});
