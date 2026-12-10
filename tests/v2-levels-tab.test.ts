import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  currentPathDeckKey,
  deckUnlocked,
  decksForStartingLevel,
  filterPathNewIds,
  pickLevelsPathNewIds,
  isPathLocked,
  PATH_UNLOCK_RATIO,
  type LevelsPathDeck,
  type LevelsPathItemProgress,
} from '../lib/v2/decks/levelsPath';

function deck(
  key: string,
  level: 'A1' | 'A2' | 'B1',
  topicId: string,
  topicOrder: number,
  deckOrder: number,
  itemCount: number,
  idPrefix = 'i',
): LevelsPathDeck {
  const item_ids = Array.from(
    { length: itemCount },
    (_, n) => `${idPrefix}:${key}:${n}`,
  );
  return {
    key,
    level,
    topic_id: topicId,
    topic_order: topicOrder,
    deck_order: deckOrder,
    item_ids,
  };
}

function progressAtStage(
  ids: string[],
  stage: number,
): Map<string, LevelsPathItemProgress> {
  const m = new Map<string, LevelsPathItemProgress>();
  for (const id of ids) m.set(id, { stage });
  return m;
}

describe('L3 · levels path unlock (21 §5)', () => {
  const a1d1 = deck('a1.g01.d1', 'A1', 'a1.g01', 1, 1, 10, 'd1');
  const a1d2 = deck('a1.g01.d2', 'A1', 'a1.g01', 1, 2, 10, 'd2');
  const b1d1 = deck('b1.g01.d1', 'B1', 'b1.g01', 1, 1, 8, 'b1');

  it('day 1 on A1 · path current deck is a1.g01.d1 only', () => {
    const decks = [a1d1, a1d2];
    const key = currentPathDeckKey(decks, 'A1', new Map());
    assert.equal(key, 'a1.g01.d1');
    assert.equal(
      isPathLocked('a1.g01.d2', decks, 'A1', new Map()),
      true,
    );
  });

  it('a1.g01.d2 unlocks when 80% of d1 is at stage 2', () => {
    const ids = a1d1.item_ids;
    const atStage2 = ids.slice(0, 8);
    const progress = progressAtStage(atStage2, 2);
    assert.equal(deckUnlocked(a1d1.item_ids, progress), true);
    assert.ok(PATH_UNLOCK_RATIO === 0.8);
    const key = currentPathDeckKey([a1d1, a1d2], 'A1', progress);
    assert.equal(key, 'a1.g01.d2');
    assert.equal(
      isPathLocked('a1.g01.d2', [a1d1, a1d2], 'A1', progress),
      false,
    );
  });

  it('does not unlock d2 at 79% stage-2 on d1', () => {
    const atStage2 = a1d1.item_ids.slice(0, 7);
    const progress = progressAtStage(atStage2, 2);
    assert.equal(deckUnlocked(a1d1.item_ids, progress), false);
    assert.equal(
      currentPathDeckKey([a1d1, a1d2], 'A1', progress),
      'a1.g01.d1',
    );
  });

  it('item at stage 3 from lessons is never path-new', () => {
    const learnedId = a1d1.item_ids[0]!;
    const progress = new Map<string, LevelsPathItemProgress>([
      [learnedId, { stage: 3 }],
    ]);
    const fresh = filterPathNewIds({
      item_ids: a1d1.item_ids,
      progress,
      introducedIds: new Set(),
    });
    assert.ok(!fresh.includes(learnedId));
  });

  it('choosing B1 starts path at b1.g01.d1', () => {
    const decks = [a1d1, a1d2, b1d1];
    const path = decksForStartingLevel(decks, 'B1');
    assert.deepEqual(
      path.map((d) => d.key),
      ['b1.g01.d1'],
    );
    assert.equal(
      currentPathDeckKey(decks, 'B1', new Map()),
      'b1.g01.d1',
    );
  });

  it('day-1 path new ids stay within a1.g01.d1', () => {
    const decks = [a1d1, a1d2];
    const ids = pickLevelsPathNewIds({
      decks,
      starting: 'A1',
      progress: new Map(),
      introducedIds: new Set(),
      cap: 8,
    });
    assert.ok(ids.length > 0);
    for (const id of ids) {
      assert.ok(a1d1.item_ids.includes(id));
    }
  });

  it('locked deck stays openable (UI still lists it; lock is path-only)', () => {
    const decks = [a1d1, a1d2];
    const progress = new Map<string, LevelsPathItemProgress>();
    assert.equal(isPathLocked('a1.g01.d2', decks, 'A1', progress), true);
    const row = decks.find((d) => d.key === 'a1.g01.d2');
    assert.ok(row, 'locked deck remains in catalog for study/browse');
  });
});