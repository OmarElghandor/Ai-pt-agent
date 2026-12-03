import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { shouldShowCustomSessionDone } from '../components/v2/cards/reviewSessionHelpers';
import {
  CUSTOM_DECK_NEW_PER_DAY,
  newCardsByDayKey,
  pickSessionQueue,
} from '../lib/v2/decks/session';

describe('group review · per-group new-card day key', () => {
  it('full-deck key is local_date only', () => {
    assert.equal(newCardsByDayKey('2026-12-02'), '2026-12-02');
    assert.equal(newCardsByDayKey('2026-12-02', null), '2026-12-02');
    assert.equal(newCardsByDayKey('2026-12-02', '  '), '2026-12-02');
  });

  it('group key is date:groupId', () => {
    assert.equal(
      newCardsByDayKey('2026-12-02', 'describe'),
      '2026-12-02:describe',
    );
  });

  it('group cap is independent of deck-wide day usage', () => {
    const byDay: Record<string, number> = {
      '2026-12-02': CUSTOM_DECK_NEW_PER_DAY, // الكل already used 10
    };
    const date = '2026-12-02';
    const groupKey = newCardsByDayKey(date, 'describe');
    const deckKey = newCardsByDayKey(date);
    const alreadyGroup = Number(byDay[groupKey] ?? 0);
    const alreadyDeck = Number(byDay[deckKey] ?? 0);
    assert.equal(alreadyDeck, CUSTOM_DECK_NEW_PER_DAY);
    assert.equal(alreadyGroup, 0);

    const item_ids = Array.from(
      { length: 15 },
      (_, i) => `ugc.pt-PT.g${i}.noun`,
    );
    const { neu } = pickSessionQueue({
      item_ids,
      states: new Map(),
      alreadyNewToday: alreadyGroup,
      now: new Date('2026-12-02T12:00:00Z'),
    });
    assert.equal(neu.length, CUSTOM_DECK_NEW_PER_DAY);

    const { neu: neuDeckStarved } = pickSessionQueue({
      item_ids,
      states: new Map(),
      alreadyNewToday: alreadyDeck,
      now: new Date('2026-12-02T12:00:00Z'),
    });
    assert.equal(neuDeckStarved.length, 0);
  });
});

describe('group review · empty vs done', () => {
  it('empty cards never show خلّصت', () => {
    assert.equal(
      shouldShowCustomSessionDone({
        cardsLength: 0,
        customDone: true,
        customRated: 0,
      }),
      false,
    );
  });

  it('done after a non-empty session', () => {
    assert.equal(
      shouldShowCustomSessionDone({
        cardsLength: 5,
        customDone: true,
        customRated: 5,
      }),
      true,
    );
  });

  it('in progress with cards is not done', () => {
    assert.equal(
      shouldShowCustomSessionDone({
        cardsLength: 3,
        customDone: false,
        customRated: 1,
      }),
      false,
    );
  });
});
