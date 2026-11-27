import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyHumanFeel,
  checkHumanFeel,
  stripOffendingOpener,
} from '@/lib/v2/convo/tutor/humanFeel';

describe('conversations v5 V7 · human feel', () => {
  it('three replies never share the same first-3-word opener', () => {
    const a = 'Olá tudo bem contigo hoje?';
    const b = 'Olá tudo bem e tu?';
    const c = 'Que fixe! E o trabalho?';
    assert.equal(
      checkHumanFeel({
        replyPt: b,
        lastCharacterReplies: [a],
      }).ok,
      false,
    );
    assert.equal(
      checkHumanFeel({
        replyPt: c,
        lastCharacterReplies: [a, b],
      }).ok,
      true,
    );
  });

  it('stock opener is flagged then regenerated or stripped', async () => {
    const bad = 'Muito bem! Agora vamos praticar esquerda.';
    assert.equal(
      checkHumanFeel({
        replyPt: bad,
        lastCharacterReplies: [],
      }).issue,
      'stock_opener',
    );

    let regenCalls = 0;
    const felt = await applyHumanFeel({
      replyPt: bad,
      lastCharacterReplies: [],
      regenerate: async () => {
        regenCalls += 1;
        // Still stock — force strip path.
        return 'Ótimo! Vamos falar de comida.';
      },
    });
    assert.equal(regenCalls, 1);
    assert.equal(felt.stripped, true);
    assert.ok(!/^muito bem/i.test(felt.text));
    assert.ok(!/^ótimo/i.test(felt.text));
  });

  it('stripOffendingOpener removes leading stock clause', () => {
    const out = stripOffendingOpener(
      'Excelente! E tu, gostas de café?',
    );
    assert.match(out, /gostas de café/i);
    assert.ok(!/^excelente/i.test(out));
  });

  it('praise blocked on consecutive replies', () => {
    const got = checkHumanFeel({
      replyPt: 'Ah, disseste à direita — excelente!',
      lastCharacterReplies: ['Que fixe, boa frase.'],
      prevHadPraise: true,
    });
    assert.equal(got.issue, 'praise_too_soon');
  });
});
