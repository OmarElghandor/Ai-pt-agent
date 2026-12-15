import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chunkLevelsDecks } from '../lib/v2/decks/levelsWeekChunks';

function deck(n: number, learned = 0, total = 10) {
  return {
    key: `a1.d${n}`,
    total,
    learned,
  };
}

describe('chunkLevelsDecks', () => {
  it('groups path-ordered decks into weeks of 6', () => {
    const decks = Array.from({ length: 14 }, (_, i) => deck(i + 1));
    const chunks = chunkLevelsDecks(decks, 6);
    assert.equal(chunks.length, 3);
    assert.equal(chunks[0]!.week, 1);
    assert.equal(chunks[0]!.decks.length, 6);
    assert.equal(chunks[1]!.decks.length, 6);
    assert.equal(chunks[2]!.decks.length, 2);
    assert.equal(chunks[0]!.total, 60);
  });

  it('sums learned across the chunk', () => {
    const decks = [deck(1, 3, 10), deck(2, 5, 10)];
    const [w1] = chunkLevelsDecks(decks, 6);
    assert.equal(w1!.learned, 8);
    assert.equal(w1!.total, 20);
  });
});
