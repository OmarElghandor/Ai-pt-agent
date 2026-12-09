import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyStudyChoice,
  browseWritesItemState,
  costLinePastBudget,
  earlyReviewInterval,
  includeDueFromDeckState,
  includeNewFromDeckState,
  needsStudyChoice,
  orderStudyingDecks,
  pathStartsStudying,
  pauseStudying,
  pushLastDeck,
  showContinueStudy,
} from '../lib/v2/decks/deckStudy';

describe('U2 · deck study states', () => {
  it('first open needs choice; studying shows continue', () => {
    assert.equal(needsStudyChoice('none'), true);
    assert.equal(needsStudyChoice('browsing'), true);
    assert.equal(showContinueStudy('studying'), true);
    assert.equal(showContinueStudy('none'), false);
  });

  it('browsing writes no item state and adds nothing to new queue', () => {
    assert.equal(browseWritesItemState(), false);
    assert.equal(includeNewFromDeckState('browsing'), false);
    assert.equal(includeDueFromDeckState('browsing'), false);
  });

  it('studying includes new + due; paused keeps due only', () => {
    assert.equal(includeNewFromDeckState('studying'), true);
    assert.equal(includeDueFromDeckState('studying'), true);
    assert.equal(includeNewFromDeckState('paused'), false);
    assert.equal(includeDueFromDeckState('paused'), true);
  });

  it('path deck becomes studying without choice', () => {
    const r = pathStartsStudying(new Date('2026-12-09T10:00:00Z'));
    assert.equal(r.state, 'studying');
    assert.ok(r.started_at);
  });

  it('two studying decks share oldest-started first', () => {
    const order = orderStudyingDecks([
      { deck_id: 'b', started_at: '2026-12-09T12:00:00Z' },
      { deck_id: 'a', started_at: '2026-12-09T08:00:00Z' },
      { deck_id: 'c', started_at: null },
    ]);
    assert.deepEqual(order, ['a', 'b']);
  });

  it('cost line appears only past budget and never blocks', () => {
    assert.equal(
      costLinePastBudget({
        extraNewCards: 0,
        avgReviewSeconds: 20,
        expectedReviewsNext7Days: 3,
      }),
      null,
    );
    const line = costLinePastBudget({
      extraNewCards: 5,
      avgReviewSeconds: 20,
      expectedReviewsNext7Days: 3,
    });
    assert.ok(line?.includes('لو كمّلت'));
  });

  it('early correct review halves the interval step', () => {
    assert.equal(earlyReviewInterval(8), 4);
    assert.equal(earlyReviewInterval(1), 1);
  });

  it('choice + pause + last decks', () => {
    assert.equal(applyStudyChoice('browse').state, 'browsing');
    assert.equal(applyStudyChoice('study').state, 'studying');
    assert.equal(pauseStudying().state, 'paused');
    const last = pushLastDeck(
      [{ deck_id: '1', opened_at: 'a', mode: 'study' }],
      { deck_id: '2', opened_at: 'b', mode: 'browse' },
    );
    assert.equal(last[0]?.deck_id, '2');
    assert.equal(last.length, 2);
  });
});
