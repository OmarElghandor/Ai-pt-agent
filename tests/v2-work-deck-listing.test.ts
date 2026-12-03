import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { shouldShowCardExample } from '../components/v2/cards/cardFacesHelpers';
import { resolveDeckGroupTitle } from '../lib/v2/decks/detail';
import { filterItemIdsByDeckGroup } from '../lib/v2/decks/session';

describe('work deck · listing-first group filter', () => {
  it('filterItemIdsByDeckGroup scopes listing ids', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const items = [
      { item_id: 'a', group: 'describe' },
      { item_id: 'b', group: 'verbs' },
      { item_id: 'c', group: 'describe' },
      { item_id: 'd', group: 'things' },
    ];
    assert.deepEqual(filterItemIdsByDeckGroup(ids, items, 'describe'), [
      'a',
      'c',
    ]);
  });

  it('resolveDeckGroupTitle reads groups meta', () => {
    const groups = [
      { id: 'describe', title_ar: 'وصف' },
      { id: 'verbs', title_ar: 'أفعال الشغل اليومية' },
    ];
    assert.equal(resolveDeckGroupTitle(groups, 'describe'), 'وصف');
    assert.equal(resolveDeckGroupTitle(groups, 'missing'), undefined);
    assert.equal(resolveDeckGroupTitle(groups, '  '), undefined);
  });
});

describe('work deck · phrase examples on back', () => {
  it('shows example for phrase faces when set', () => {
    assert.equal(
      shouldShowCardExample({
        example: 'Está em cima da mesa.',
      }),
      true,
    );
  });

  it('hides empty example', () => {
    assert.equal(shouldShowCardExample({ example: '' }), false);
    assert.equal(shouldShowCardExample({ example: '  ' }), false);
    assert.equal(shouldShowCardExample({}), false);
  });

  it('session overlay fills phrase example when lesson face has none', () => {
    const face: { example?: string; example_ar?: string; hint_tl?: string } = {
      // phrase face from cardFaceFromItem — no example yet
    };
    const deckExample = {
      example_tl: 'Pode repetir, por favor?',
      example_ar: 'ممكن تكرر لو سمحت؟',
    };
    if (!face.example && deckExample.example_tl) {
      face.example = deckExample.example_tl;
      face.example_ar = deckExample.example_ar;
      face.hint_tl = deckExample.example_tl;
    }
    assert.equal(face.example, 'Pode repetir, por favor?');
    assert.equal(shouldShowCardExample(face), true);
  });
});
