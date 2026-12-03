import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  WORK_DECK_KEY,
  WORK_DECK_TAB,
} from '../lib/v2/decks/importWorkDeck';
import { filterItemIdsByDeckGroup } from '../lib/v2/decks/session';
import {
  WORK_GROUP_CHIP_LABEL,
  getWorkDeckTabHome,
  splitDueAndUnseen,
} from '../lib/v2/decks/workTab';
import type { ItemState } from '../lib/v2/progress';

function blankState(
  item_id: string,
  card: Partial<ItemState['card']> = {},
): ItemState {
  return {
    user_id: 'u1',
    item_id,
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
      ...card,
    },
    lastImplicitReviewLocalDate: null,
    weakToolIds: [],
    opt_in_card: true,
  };
}

describe('T3 UI · work tab helpers', () => {
  it('chip labels cover every work-deck group id', () => {
    for (const id of [
      'verbs',
      'instructions',
      'class',
      'position',
      'describe',
      'things',
    ]) {
      assert.ok(WORK_GROUP_CHIP_LABEL[id], `missing chip for ${id}`);
    }
  });

  it('returns empty home when mongo is not configured', async () => {
    const prev = process.env.MONGODB_URI;
    delete process.env.MONGODB_URI;
    const home = await getWorkDeckTabHome({
      user_id: 'u1',
      local_date: '2026-12-02',
    });
    assert.equal(home.empty, true);
    assert.equal(home.deck_id, null);
    assert.equal(home.groups.length, 0);
    if (prev != null) process.env.MONGODB_URI = prev;
  });

  it('work deck constants match import', () => {
    assert.equal(WORK_DECK_TAB, 'work');
    assert.equal(WORK_DECK_KEY, 'everyday-actions');
  });
});

describe('group-scoped session filter', () => {
  it('filterItemIdsByDeckGroup keeps only that group', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const items = [
      { item_id: 'a', group: 'verbs' },
      { item_id: 'b', group: 'class' },
      { item_id: 'c', group: 'verbs' },
      { item_id: 'd', group: 'things' },
    ];
    assert.deepEqual(filterItemIdsByDeckGroup(ids, items, 'verbs'), [
      'a',
      'c',
    ]);
    assert.deepEqual(filterItemIdsByDeckGroup(ids, items, 'class'), ['b']);
    assert.deepEqual(filterItemIdsByDeckGroup(ids, items, 'missing'), []);
  });

  it('splitDueAndUnseen reports due and new for a group', () => {
    const now = new Date('2026-12-02T12:00:00.000Z');
    const states = new Map<string, ItemState>([
      [
        'due1',
        blankState('due1', {
          dueAt: '2026-12-01T00:00:00.000Z',
        }),
      ],
      [
        'future',
        blankState('future', {
          dueAt: '2026-12-10T00:00:00.000Z',
        }),
      ],
      [
        'mastered',
        blankState('mastered', {
          masteryLevel: 'mastered',
          dueAt: '2026-12-01T00:00:00.000Z',
        }),
      ],
    ]);
    const split = splitDueAndUnseen(
      ['due1', 'future', 'mastered', 'new1'],
      states,
      now,
    );
    assert.equal(split.due, 1);
    assert.equal(split.unseen, 1);
  });
});
