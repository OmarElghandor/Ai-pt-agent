import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  allowArabicToPortuguese,
  buildRankedSessionQueue,
  capDueByScore,
  wasRatedToday,
  workDeckDueCap,
} from '../lib/v2/decks/sessionRank';
import { skipInDailyCurriculum } from '../lib/v2/decks/dailyExclusion';
import {
  learnerNeed,
  priorityScore,
} from '../lib/v2/weights/priorityScore';
import { buildTodayQueue } from '../lib/v2/progress/cards';
import type { CardCandidate, ItemState } from '../lib/v2/progress';

function state(
  partial: Partial<ItemState> & { item_id: string },
): ItemState {
  return {
    user_id: 'u1',
    target_lang: 'pt-PT',
    introducedDay: 1,
    usedCorrectlyIn: [],
    levels: { heard: 0, understood: 0, said: 0, used: 0 },
    skills: {},
    card: {
      interval: 0,
      dueAt: null,
      masteryLevel: 'learning',
      consecutiveCorrect: 0,
      face: 'recognize',
      knowCheckDueAt: null,
      ...partial.card,
    },
    lastImplicitReviewLocalDate: null,
    lastCardReviewLocalDate: partial.lastCardReviewLocalDate ?? null,
    weakToolIds: [],
    stage: partial.stage ?? 1,
    item_id: partial.item_id,
  };
}

describe('T3 · priority score (shared)', () => {
  it('higher weight × need ranks first', () => {
    const a = priorityScore(75, learnerNeed({ stage: 1 }));
    const b = priorityScore(15, learnerNeed({ stage: 4, consecutiveCorrect: 5 }));
    assert.ok(a > b);
  });
});

describe('T3 · ranked work session queue', () => {
  it('day 1 gives 10 new cards and they are the 10 highest weights', () => {
    const now = new Date('2026-12-06T12:00:00.000Z');
    const ids = Array.from({ length: 20 }, (_, i) => `id-${i}`);
    const weightById = new Map(ids.map((id, i) => [id, 100 - i]));
    const { neu, ordered } = buildRankedSessionQueue({
      item_ids: ids,
      stateById: new Map(),
      weightById,
      local_date: '2026-12-06',
      now,
      alreadyNewToday: 0,
      newCap: 10,
      dueCap: 40,
    });
    assert.equal(neu.length, 10);
    assert.deepEqual(ordered, ids.slice(0, 10));
  });

  it('item rated today is skipped', () => {
    const now = new Date('2026-12-06T12:00:00.000Z');
    const stateById = new Map([
      [
        'a',
        {
          weight: 90,
          dueAt: '2026-12-05T00:00:00.000Z',
          lastCardReviewLocalDate: '2026-12-06',
        },
      ],
      [
        'b',
        {
          weight: 50,
          dueAt: '2026-12-05T00:00:00.000Z',
        },
      ],
    ]);
    assert.equal(wasRatedToday(stateById.get('a'), '2026-12-06'), true);
    const { due } = buildRankedSessionQueue({
      item_ids: ['a', 'b'],
      stateById,
      local_date: '2026-12-06',
      now,
      alreadyNewToday: 0,
      newCap: 10,
      dueCap: 40,
    });
    assert.deepEqual(due, ['b']);
  });

  it('more than 40 due cards drops the lowest scores first', () => {
    const now = new Date('2026-12-06T12:00:00.000Z');
    const ids = Array.from({ length: 50 }, (_, i) => `d-${i}`);
    const stateById = new Map(
      ids.map((id, i) => [
        id,
        {
          weight: 100 - i,
          dueAt: '2026-12-01T00:00:00.000Z',
        },
      ]),
    );
    const capped = capDueByScore(ids, stateById, now, 40);
    assert.equal(capped.length, 40);
    assert.equal(capped[0], 'd-0');
    assert.equal(capped[39], 'd-39');
    assert.ok(!capped.includes('d-49'));
  });

  it('group filter only shows that group via item_ids intersection', () => {
    const now = new Date('2026-12-06T12:00:00.000Z');
    const { ordered } = buildRankedSessionQueue({
      item_ids: ['v1', 'v2'],
      stateById: new Map([
        ['v1', { weight: 80 }],
        ['v2', { weight: 70 }],
        ['c1', { weight: 99 }],
      ]),
      local_date: '2026-12-06',
      now,
      alreadyNewToday: 0,
      newCap: 10,
      dueCap: 40,
    });
    assert.ok(!ordered.includes('c1'));
    assert.equal(ordered.length, 2);
  });

  it('understand cards never show Arabic → Portuguese', () => {
    assert.equal(allowArabicToPortuguese('understand'), false);
    assert.equal(allowArabicToPortuguese('produce'), true);
    assert.equal(allowArabicToPortuguese(undefined), true);
  });

  it('intensive due cap defaults to 60', () => {
    assert.equal(workDeckDueCap(false), 40);
    assert.equal(workDeckDueCap(true), 60);
  });
});

describe('T3 · daily deck exclusion', () => {
  it('work-deck pool items never enter the daily deck', () => {
    assert.equal(
      skipInDailyCurriculum({
        item_id: 'ugc.pt-PT.x.noun',
        source: 'work_deck',
        local_date: '2026-12-06',
      }),
      true,
    );
    assert.equal(
      skipInDailyCurriculum({
        item_id: 'verb.fazer',
        source: null,
        local_date: '2026-12-06',
      }),
      false,
    );
  });

  it('item rated today in work session is skipped in daily queue', () => {
    const cand: CardCandidate = {
      item_id: 'verb.fazer',
      introducedDay: 3,
      state: state({
        item_id: 'verb.fazer',
        lastCardReviewLocalDate: '2026-12-06',
        card: { dueAt: '2026-12-05T00:00:00.000Z' } as ItemState['card'],
      }),
      isWeak: false,
      hasOpenReports: false,
      eligible: true,
    };
    const queue = buildTodayQueue({
      currentDay: 5,
      candidates: [cand],
      localDate: '2026-12-06',
    });
    assert.equal(queue.length, 0);
  });
});
