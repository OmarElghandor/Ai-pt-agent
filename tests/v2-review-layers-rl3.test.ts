/**
 * RL3 · Level-week review (25 §4)
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { earlyReviewInterval } from '../lib/v2/decks/deckStudy';
import {
  WEEK_SESSION_CAP,
  buildWeekReviewQueue,
  weekProgressDeltaLine,
  weekReviewButtonLabel,
  weekReviewEndTitle,
} from '../lib/v2/decks/weekReviewSession';

function doc(opts: {
  stage: number;
  dueAt?: string | null;
  lastCardReviewLocalDate?: string | null;
  consecutiveCorrect?: number;
}): Record<string, unknown> {
  return {
    stage: opts.stage,
    stage_at: '2026-12-01',
    lastCardReviewLocalDate: opts.lastCardReviewLocalDate ?? null,
    card: {
      dueAt: opts.dueAt ?? null,
      consecutiveCorrect: opts.consecutiveCorrect ?? 1,
      interval: 4,
      masteryLevel: 'learning',
    },
  };
}

describe('RL3 · week review queue', () => {
  const now = new Date('2026-12-18T12:00:00Z');
  const local_date = '2026-12-18';
  const weekIds = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

  it('queue holds only the week item ids; due before studied-not-due', () => {
    const stateById = new Map<string, Record<string, unknown>>([
      [
        'a',
        doc({
          stage: 2,
          dueAt: '2026-12-17T12:00:00Z',
        }),
      ],
      [
        'b',
        doc({
          stage: 2,
          dueAt: '2026-12-20T12:00:00Z',
        }),
      ],
      [
        'c',
        doc({
          stage: 4,
          dueAt: '2026-12-17T12:00:00Z',
        }),
      ],
      [
        'd',
        doc({
          stage: 3,
          dueAt: '2026-12-19T12:00:00Z',
        }),
      ],
    ]);
    const rankState = new Map(
      weekIds.map((id) => [
        id,
        {
          stage: Number(stateById.get(id)?.stage ?? 1),
          consecutiveCorrect: 1,
          dueAt: (stateById.get(id)?.card as { dueAt?: string })?.dueAt ?? null,
          lastCardReviewLocalDate: null,
          weight: 1,
        },
      ]),
    );

    const q = buildWeekReviewQueue({
      item_ids: weekIds,
      deckOrderedIds: weekIds,
      stateById,
      rankState,
      local_date,
      now,
      includeNew: false,
    });

    assert.ok(q.cards.every((c) => weekIds.includes(c.item_id)));
    assert.ok(!q.cards.some((c) => c.item_id === 'c'), 'learned excluded');
    const kinds = q.cards.map((c) => c.kind);
    const firstEarly = kinds.indexOf('early');
    const lastDue = kinds.lastIndexOf('due');
    if (firstEarly >= 0 && lastDue >= 0) {
      assert.ok(lastDue < firstEarly, 'due before early');
    }
    assert.ok(q.cards.some((c) => c.item_id === 'a' && c.kind === 'due'));
    assert.ok(q.cards.some((c) => c.item_id === 'b' && c.kind === 'early'));
    assert.ok(q.cards.some((c) => c.item_id === 'd' && c.kind === 'early'));
  });

  it('correct not-due card moves half a step', () => {
    assert.equal(earlyReviewInterval(8), 4);
    assert.equal(earlyReviewInterval(1), 1);
  });

  it('new cards appear only after includeNew tap; never blocked past budget', () => {
    const stateById = new Map<string, Record<string, unknown>>();
    const rankState = new Map(
      weekIds.map((id) => [id, { weight: 1 } as const]),
    );
    const without = buildWeekReviewQueue({
      item_ids: weekIds,
      deckOrderedIds: weekIds,
      stateById,
      rankState,
      local_date,
      now,
      includeNew: false,
    });
    assert.equal(without.cards.filter((c) => c.kind === 'new').length, 0);

    const withNew = buildWeekReviewQueue({
      item_ids: weekIds,
      deckOrderedIds: weekIds,
      stateById,
      rankState,
      local_date,
      now,
      includeNew: true,
      newCap: 10,
    });
    assert.equal(withNew.cards.filter((c) => c.kind === 'new').length, 7);
  });

  it('cards rated today elsewhere are skipped and counted', () => {
    const stateById = new Map<string, Record<string, unknown>>([
      [
        'a',
        doc({
          stage: 2,
          dueAt: '2026-12-17T12:00:00Z',
          lastCardReviewLocalDate: local_date,
        }),
      ],
      [
        'b',
        doc({
          stage: 2,
          dueAt: '2026-12-17T12:00:00Z',
        }),
      ],
    ]);
    const rankState = new Map([
      ['a', { stage: 2, dueAt: '2026-12-17T12:00:00Z', weight: 1 }],
      ['b', { stage: 2, dueAt: '2026-12-17T12:00:00Z', weight: 1 }],
    ]);
    const q = buildWeekReviewQueue({
      item_ids: ['a', 'b'],
      deckOrderedIds: ['a', 'b'],
      stateById,
      rankState,
      local_date,
      now,
      includeNew: false,
    });
    assert.equal(q.rated_today_skipped, 1);
    assert.deepEqual(
      q.cards.map((c) => c.item_id),
      ['b'],
    );
  });

  it('session never exceeds 40; leftover for كمّل', () => {
    const ids = Array.from({ length: 50 }, (_, i) => `x${i}`);
    const stateById = new Map(
      ids.map((id) => [
        id,
        doc({ stage: 2, dueAt: '2026-12-17T12:00:00Z' }),
      ]),
    );
    const rankState = new Map(
      ids.map((id) => [
        id,
        { stage: 2, dueAt: '2026-12-17T12:00:00Z', weight: 1 },
      ]),
    );
    const q = buildWeekReviewQueue({
      item_ids: ids,
      deckOrderedIds: ids,
      stateById,
      rankState,
      local_date,
      now,
      includeNew: false,
      cap: WEEK_SESSION_CAP,
    });
    assert.equal(q.cards.length, 40);
    assert.equal(q.leftover, 10);
  });

  it('end copy has no restart; week title and before→after line', () => {
    assert.match(weekReviewEndTitle(8), /الأسبوع/);
    assert.match(weekReviewButtonLabel(8, 22), /٢٢/);
    assert.match(weekReviewButtonLabel(8, 0), /مفيش حاجة/);
    const line = weekProgressDeltaLine(
      { studied: 24, learned: 4, total: 60 },
      { studied: 31, learned: 4, total: 60 },
    );
    assert.match(line, /درستها/);
    assert.match(line, /اتحفظت/);
    assert.ok(!line.toLowerCase().includes('restart'));
  });

  it('work items excluded from week while intensive', () => {
    const stateById = new Map([
      ['work.1', doc({ stage: 2, dueAt: '2026-12-17T12:00:00Z' })],
      ['level.1', doc({ stage: 2, dueAt: '2026-12-17T12:00:00Z' })],
    ]);
    const rankState = new Map([
      ['work.1', { stage: 2, weight: 1 }],
      ['level.1', { stage: 2, weight: 1 }],
    ]);
    const q = buildWeekReviewQueue({
      item_ids: ['work.1', 'level.1'],
      deckOrderedIds: ['work.1', 'level.1'],
      stateById,
      rankState,
      local_date,
      now,
      includeNew: false,
      workItemIds: new Set(['work.1']),
      workIntensive: true,
    });
    assert.deepEqual(
      q.cards.map((c) => c.item_id),
      ['level.1'],
    );
  });
});
