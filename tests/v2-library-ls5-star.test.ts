import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { editToken, starToken } from '../lib/v2/library/tokens';
import { layoutFromFormat } from '../lib/v2/library/types';

describe('LS5 fields', () => {
  it('stars a token with key: true', () => {
    const tokens = [
      {
        surface: 'despesas',
        lemma: 'despesa',
        pos: 'n',
        meaning_ar: 'المصاريف',
      },
    ];
    const next = starToken(tokens, 0, true);
    assert.equal(next[0]!.key, true);
    const cleared = editToken(next, 0, { key: false });
    assert.equal(cleared[0]!.key, false);
  });

  it('derives stage layout from phone_call and chat', () => {
    assert.equal(layoutFromFormat('phone_call'), 'stage');
    assert.equal(layoutFromFormat('chat'), 'stage');
    assert.equal(layoutFromFormat('situation'), 'transcript');
  });
});
