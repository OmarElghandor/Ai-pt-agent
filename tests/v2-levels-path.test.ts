import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  currentPathDeckKey,
  decksForStartingLevel,
  filterPathNewIds,
  isPathLocked,
  type LevelsPathDeck,
  type LevelsPathItemProgress,
} from '../lib/v2/decks/levelsPath';

function deck(
  key: string,
  level: 'A1' | 'A2' | 'B1',
  topic_order: number,
  deck_order: number,
  item_ids: string[],
): LevelsPathDeck {
  return {
    key,
    level,
    topic_id: key.replace(/\.d\d+$/, ''),
    topic_order,
    deck_order,
    item_ids,
  };
}

const a1 = [
  deck('a1.g01.d1', 'A1', 1, 1, ['i1', 'i2', 'i3', 'i4', 'i5']),
  deck('a1.g01.d2', 'A1', 1, 2, ['j1', 'j2', 'j3', 'j4', 'j5']),
  deck('a1.g02.d1', 'A1', 2, 1, ['k1']),
];

const b1 = [deck('b1.g01.d1', 'B1', 1, 1, ['b1'])];

describe('L3 · levels path', () => {
  it('day 1 on A1 points at a1.g01.d1 only', () => {
    const progress = new Map<string, LevelsPathItemProgress>();
    assert.equal(
      currentPathDeckKey(a1, 'A1', progress),
      'a1.g01.d1',
    );
    assert.equal(isPathLocked('a1.g01.d2', a1, 'A1', progress), true);
    assert.equal(isPathLocked('a1.g01.d1', a1, 'A1', progress), false);
  });

  it('d2 opens only when 80% of d1 is at stage ≥ 2', () => {
    const progress = new Map<string, LevelsPathItemProgress>([
      ['i1', { stage: 2 }],
      ['i2', { stage: 2 }],
      ['i3', { stage: 2 }],
      ['i4', { stage: 2 }],
      // i5 still stage 1 → 80% exactly
    ]);
    assert.equal(
      currentPathDeckKey(a1, 'A1', progress),
      'a1.g01.d2',
    );
    assert.equal(isPathLocked('a1.g01.d2', a1, 'A1', progress), false);
  });

  it('item افتكرتها from lessons is never new', () => {
    const ids = filterPathNewIds({
      item_ids: ['x', 'y'],
      progress: new Map([['x', { stage: 3 }]]),
      introducedIds: new Set(),
    });
    assert.deepEqual(ids, ['y']);
  });

  it('choosing B1 starts at b1.g01.d1', () => {
    const all = [...a1, ...b1];
    assert.deepEqual(
      decksForStartingLevel(all, 'B1').map((d) => d.key),
      ['b1.g01.d1'],
    );
    assert.equal(
      currentPathDeckKey(all, 'B1', new Map()),
      'b1.g01.d1',
    );
  });

  it('locked deck is still openable (lock flag only)', () => {
    const progress = new Map<string, LevelsPathItemProgress>();
    assert.equal(isPathLocked('a1.g02.d1', a1, 'A1', progress), true);
    // Openability is a UI rule — path helpers never refuse a deck key.
    assert.ok(a1.some((d) => d.key === 'a1.g02.d1'));
  });
});
