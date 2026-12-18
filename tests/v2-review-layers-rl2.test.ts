/**
 * RL2 · Work layer isolated (25 §2 / §2.1 / §5)
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildWorkHomeRow,
  countWorkLayerQueue,
  excludeWorkIdsFromLayerB,
  workLayerNewCap,
} from '../lib/v2/decks/reviewLayers';
import { mergeTodayQueues } from '../lib/v2/decks/todaySession';
import {
  allocateAutomaticNewSlots,
  shrinkNewBudget,
} from '../lib/v2/practice/newCardBudget';
import { splitDailyReviewQueue } from '../lib/v2/practice/dailyReviewSession';
import { buildDailyReviewHomeCard } from '../lib/v2/practice/dailyReviewSession';
import { emptyDailyReviewDayState } from '../lib/v2/practice/dailyReviewSession';

describe('RL2 · work excluded from layer B', () => {
  it('no work item in morning or evening while intensive', () => {
    const workIds = new Set(['work.a', 'work.b', 'overlap']);
    const candidates = ['level.1', 'work.a', 'overlap', 'level.2', 'work.b'];
    const forB = excludeWorkIdsFromLayerB(candidates, workIds, true);
    assert.deepEqual(forB, ['level.1', 'level.2']);

    const merged = mergeTodayQueues({
      curriculum: [{ item_id: 'lesson.1', bucket: 'recent' }],
      extraDue: forB.filter((id) => id.startsWith('level')),
      extraNew: [],
    });
    const split = splitDailyReviewQueue({
      newIds: merged.filter((c) => c.bucket === 'recent').map((c) => c.item_id),
      dueIds: merged.filter((c) => c.bucket !== 'recent').map((c) => c.item_id),
      sessionCap: 30,
    });
    const all = [...split.morning, ...split.evening].map((c) => c.item_id);
    assert.ok(!all.includes('work.a'));
    assert.ok(!all.includes('work.b'));
    assert.ok(!all.includes('overlap'));
  });

  it('overlap item only in A before intensive_until; in B after', () => {
    const workIds = new Set(['overlap']);
    assert.deepEqual(
      excludeWorkIdsFromLayerB(['overlap', 'level.1'], workIds, true),
      ['level.1'],
    );
    assert.deepEqual(
      excludeWorkIdsFromLayerB(['overlap', 'level.1'], workIds, false),
      ['overlap', 'level.1'],
    );
  });

  it('card rated in A today is not in B today (same-day skip in queue count)', () => {
    const now = new Date('2026-12-18T12:00:00Z');
    const { due, neu, count } = countWorkLayerQueue({
      item_ids: ['a', 'b', 'c'],
      stateById: new Map([
        [
          'a',
          {
            dueAt: now.toISOString(),
            lastCardReviewLocalDate: '2026-12-18',
            hasState: true,
          },
        ],
        [
          'b',
          {
            dueAt: now.toISOString(),
            lastCardReviewLocalDate: '2026-12-17',
            hasState: true,
          },
        ],
      ]),
      local_date: '2026-12-18',
      now,
      alreadyNewToday: 0,
      newPerDay: 10,
    });
    assert.ok(!due.includes('a'));
    assert.ok(due.includes('b'));
    assert.ok(neu.includes('c'));
    assert.equal(count, 2);
  });

  it("A's 10 new cards don't lower B's budget; shrink never cuts A", () => {
    const full = allocateAutomaticNewSlots({
      effectiveCap: 10,
      requested: { lesson: 2, intensive: 0, levels_path: 8 },
    });
    assert.equal(full.intensive, 0);
    assert.equal(full.lesson + full.levels_path, 10);

    const shrunk = shrinkNewBudget({
      base: 10,
      dueToday: 50,
      normalDue: 20,
    });
    // Heavy due → automatic budget shrinks, but A's own cap stays 10.
    assert.ok(shrunk < 10);
    assert.equal(workLayerNewCap(0, 10), 10);
    assert.equal(workLayerNewCap(3, 10), 7);
  });

  it('home work_row count equals A real queue', () => {
    const now = new Date('2026-12-18T12:00:00Z');
    const { count } = countWorkLayerQueue({
      item_ids: ['w1', 'w2', 'w3', 'w4'],
      stateById: new Map([
        [
          'w1',
          {
            dueAt: now.toISOString(),
            lastCardReviewLocalDate: null,
            hasState: true,
          },
        ],
        [
          'w2',
          {
            dueAt: new Date('2026-12-20T12:00:00Z').toISOString(),
            lastCardReviewLocalDate: '2026-12-17',
            hasState: true,
          },
        ],
      ]),
      local_date: '2026-12-18',
      now,
      alreadyNewToday: 0,
      newPerDay: 10,
    });
    // w1 due + w3,w4 unseen (w2 not due) → 3
    assert.equal(count, 3);
    const row = buildWorkHomeRow({
      count,
      deck_ref: 'official:abc',
    });
    assert.equal(row.count, 3);
    assert.equal(row.status, 'ready');
    assert.match(row.label, /كلام الشغل/);

    const home = buildDailyReviewHomeCard({
      split: {
        morning: [{ item_id: 'l1', kind: 'due' }],
        evening: [],
        leftover: [],
        new_count: 0,
        review_count: 1,
      },
      state: emptyDailyReviewDayState(),
      now,
      localDate: '2026-12-18',
      work_row: row,
    });
    assert.equal(home.work_row?.count, 3);
    assert.match(home.quiet_line, /كارت جديد/);
    assert.ok(!home.quiet_line.includes('كلام الشغل'));
  });
});
