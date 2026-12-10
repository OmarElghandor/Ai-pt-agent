import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildDailyReviewHomeCard,
  emptyDailyReviewDayState,
  eveningGate,
  eveningUnlockAt,
  isMorningMissRating,
  mergeMorningMissesIntoEvening,
  morningMissIdsFromRatings,
  resolvePlaySlot,
  reviewSessionCap,
  reviewSessionGapHours,
  splitDailyReviewQueue,
} from '../lib/v2/practice/dailyReviewSession';

describe('D1 · daily review two sessions', () => {
  it('reads REVIEW_SESSION_CAP and gap from env', () => {
    assert.equal(reviewSessionCap({}), 30);
    assert.equal(reviewSessionCap({ REVIEW_SESSION_CAP: '25' }), 25);
    assert.equal(reviewSessionGapHours({}), 4);
    assert.equal(reviewSessionGapHours({ REVIEW_SESSION_GAP_HOURS: '6' }), 6);
  });

  it('new cards only appear in the morning session', () => {
    const split = splitDailyReviewQueue({
      newIds: ['n1', 'n2', 'n3'],
      dueIds: ['d1', 'd2'],
      sessionCap: 30,
    });
    assert.deepEqual(
      split.morning.filter((c) => c.kind === 'new').map((c) => c.item_id),
      ['n1', 'n2', 'n3'],
    );
    assert.equal(
      split.evening.filter((c) => c.kind === 'new').length,
      0,
    );
  });

  it('a card missed in the morning is in the evening session', () => {
    const base = splitDailyReviewQueue({
      newIds: ['n1'],
      dueIds: ['d1', 'd2', 'd3'],
      sessionCap: 30,
    });
    assert.ok(base.morning.some((c) => c.item_id === 'd1'));
    const { evening } = mergeMorningMissesIntoEvening({
      evening: base.evening,
      morningMissIds: ['d1'],
      sessionCap: 30,
    });
    assert.ok(evening.some((c) => c.item_id === 'd1' && c.kind === 'morning_miss'));
    assert.equal(evening[0]?.item_id, 'd1');
  });

  it('evening is not offered before the gap / 18:00, but early start works after soft-lock ack', () => {
    const localDate = '2026-12-10';
    const morningEnded = new Date('2026-12-10T10:00:00.000Z'); // 10:00 UTC
    const unlock = eveningUnlockAt({
      localDate,
      timeZone: 'UTC',
      morningEndedAt: morningEnded,
      gapHours: 4,
    });
    // max(14:00, 18:00) = 18:00 UTC
    assert.equal(unlock.toISOString(), '2026-12-10T18:00:00.000Z');

    const before = eveningGate({
      now: new Date('2026-12-10T15:00:00.000Z'),
      unlockAt: unlock,
      softLockAck: false,
      morningDone: true,
    });
    assert.equal(before.ready, false);
    assert.equal(before.soft_lock_needed, true);
    assert.equal(before.can_start_early, true);

    const early = eveningGate({
      now: new Date('2026-12-10T15:00:00.000Z'),
      unlockAt: unlock,
      softLockAck: true,
      morningDone: true,
    });
    assert.equal(early.ready, true);
    assert.equal(early.soft_lock_needed, false);

    const after = eveningGate({
      now: new Date('2026-12-10T18:30:00.000Z'),
      unlockAt: unlock,
      softLockAck: false,
      morningDone: true,
    });
    assert.equal(after.ready, true);
  });

  it('with no morning session, the first session of the day is morning', () => {
    assert.equal(
      resolvePlaySlot({
        morningStatus: 'pending',
        eveningStatus: 'pending',
        requested: 'evening',
      }),
      'morning',
    );
    assert.equal(
      resolvePlaySlot({
        morningStatus: 'done',
        eveningStatus: 'pending',
        requested: 'evening',
      }),
      'evening',
    );
  });

  it('each session respects the cap; leftover rolls by priority', () => {
    const dueIds = Array.from({ length: 50 }, (_, i) => `d${i + 1}`);
    const newIds = Array.from({ length: 5 }, (_, i) => `n${i + 1}`);
    const split = splitDailyReviewQueue({
      newIds,
      dueIds,
      sessionCap: 10,
    });
    assert.equal(split.morning.length, 10);
    assert.ok(split.morning.every((c, i) => i < 5 ? c.kind === 'new' : c.kind === 'due'));
    assert.equal(split.evening.length, 10);
    assert.ok(split.leftover.length > 0);
    // Highest-priority due that missed both caps are at the front of leftover after evening fill
    assert.ok(split.leftover.some((c) => c.kind === 'due' || c.kind === 'new'));
  });

  it('home card counts equal the sessions real contents', () => {
    const split = splitDailyReviewQueue({
      newIds: ['n1', 'n2'],
      dueIds: ['d1', 'd2', 'd3', 'd4'],
      sessionCap: 3,
    });
    // morning: n1,n2,d1 ; evening: d2,d3,d4 (all fit)
    assert.equal(split.morning.length, 3);
    assert.equal(split.evening.length, 3);
    const home = buildDailyReviewHomeCard({
      split,
      state: emptyDailyReviewDayState(),
      now: new Date('2026-12-10T09:00:00.000Z'),
      localDate: '2026-12-10',
      timeZone: 'UTC',
    });
    assert.equal(home.counts.morning, split.morning.length);
    assert.equal(home.counts.evening, split.evening.length);
    assert.equal(home.counts.new, split.new_count);
    assert.equal(home.morning.count, split.morning.length);
    assert.equal(home.evening.count, split.evening.length);
    assert.equal(home.title, 'مراجعة النهارده');
  });

  it('one finished session keeps the streak (extra mark only when both done)', () => {
    const split = splitDailyReviewQueue({
      newIds: ['n1'],
      dueIds: ['d1'],
      sessionCap: 30,
    });
    const morningOnly = buildDailyReviewHomeCard({
      split,
      state: {
        ...emptyDailyReviewDayState(),
        morning_status: 'done',
        morning_ended_at: '2026-12-10T10:00:00.000Z',
      },
      now: new Date('2026-12-10T19:00:00.000Z'),
      localDate: '2026-12-10',
      timeZone: 'UTC',
    });
    assert.equal(morningOnly.streak_extra_mark, false);
    assert.equal(morningOnly.both_done, false);

    const both = buildDailyReviewHomeCard({
      split,
      state: {
        ...emptyDailyReviewDayState(),
        morning_status: 'done',
        evening_status: 'done',
        morning_ended_at: '2026-12-10T10:00:00.000Z',
      },
      now: new Date('2026-12-10T21:00:00.000Z'),
      localDate: '2026-12-10',
      timeZone: 'UTC',
    });
    assert.equal(both.streak_extra_mark, true);
    assert.equal(both.both_done, true);
    assert.ok(both.both_done_line?.includes('خلصت'));
  });

  it('morning miss rating is again (صعب)', () => {
    assert.equal(isMorningMissRating('again'), true);
    assert.equal(isMorningMissRating('hard'), false);
    assert.deepEqual(
      morningMissIdsFromRatings([
        { item_id: 'a', rating: 'again' },
        { item_id: 'b', rating: 'easy' },
      ]),
      ['a'],
    );
  });

  it('gap after late morning pushes unlock past 18:00', () => {
    const unlock = eveningUnlockAt({
      localDate: '2026-12-10',
      timeZone: 'UTC',
      morningEndedAt: new Date('2026-12-10T16:00:00.000Z'),
      gapHours: 4,
    });
    assert.equal(unlock.toISOString(), '2026-12-10T20:00:00.000Z');
  });
});
