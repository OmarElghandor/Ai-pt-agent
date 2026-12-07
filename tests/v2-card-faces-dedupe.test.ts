import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  lemmaDuplicatesSentence,
  sameText,
} from '../components/v2/cards/cardFacesHelpers';

describe('card face Arabic/PT dedupe helpers', () => {
  it('sameText ignores case and trim', () => {
    assert.equal(sameText('  Foo ', 'foo'), true);
    assert.equal(sameText('a', 'b'), false);
    assert.equal(sameText('', ''), true);
  });

  it('treats ellipsis phrase frames as duplicates of filled sentences', () => {
    assert.equal(
      lemmaDuplicatesSentence(
        'Como se diz … em português?',
        'Como se diz isto em português?',
      ),
      true,
    );
    assert.equal(
      lemmaDuplicatesSentence(
        'Como se diz ... em português?',
        'Como se diz «screwdriver» em português?',
      ),
      true,
    );
    assert.equal(
      lemmaDuplicatesSentence(
        'كيف يُقال … بالبرتغالية؟',
        'كيف يُقال هذا بالبرتغالية؟',
      ),
      true,
    );
  });

  it('keeps real lemmas distinct from their sentences', () => {
    assert.equal(
      lemmaDuplicatesSentence('dizer', 'Como se diz isto em português?'),
      false,
    );
    assert.equal(
      lemmaDuplicatesSentence(
        'chave de fendas',
        'Preciso de uma chave de fendas.',
      ),
      false,
    );
  });
});
