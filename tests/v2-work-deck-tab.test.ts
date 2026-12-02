import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  WORK_DECK_KEY,
  WORK_DECK_TAB,
} from '../lib/v2/decks/importWorkDeck';
import {
  WORK_GROUP_CHIP_LABEL,
  getWorkDeckTabHome,
} from '../lib/v2/decks/workTab';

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
