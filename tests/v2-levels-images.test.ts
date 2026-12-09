import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildLevelsImageSpec,
  paletteForIndex,
  planLevelsImages,
} from '../lib/v2/decks/levelsImages';
import { levelsSentenceImageKey } from '../lib/v2/decks/sentenceCard';

describe('L5 · levels images', () => {
  it('builds spec from style + palette + scene with no model call', () => {
    const spec = buildLevelsImageSpec({
      style: 'loose watercolour',
      palette: 'teal & sand',
      scene: 'a woman stepping onto a bus',
      person: 'ela',
    });
    assert.match(spec.subject, /woman/i);
    assert.match(spec.intent, /loose watercolour/);
    assert.match(spec.intent, /teal/);
    assert.match(spec.intent, /bus/);
  });

  it('rotates palettes by item index', () => {
    const pals = ['a', 'b', 'c'];
    assert.equal(paletteForIndex(pals, 0), 'a');
    assert.equal(paletteForIndex(pals, 1), 'b');
    assert.equal(paletteForIndex(pals, 3), 'a');
  });

  it('ready keys never regenerate; N counts only picked scope', () => {
    const plan = planLevelsImages({
      scope: 'A1',
      meta: { style: 'watercolour', palettes: ['p1', 'p2'] },
      items: [
        {
          item_id: 'pt.a',
          index: 0,
          scene: 'scene a',
          person: 'eu',
          tl: 'a',
        },
        {
          item_id: 'pt.b',
          index: 1,
          scene: 'scene b',
          person: 'ela',
          tl: 'b',
        },
      ],
      statusByKey: {
        [levelsSentenceImageKey('pt.a', 1)]: 'ready',
        [levelsSentenceImageKey('pt.b', 1)]: 'missing',
      },
    });
    assert.equal(plan.ready, 1);
    assert.equal(plan.n_missing, 1);
    assert.equal(plan.to_generate[0]?.item_id, 'pt.b');
    assert.ok(plan.specs.has(levelsSentenceImageKey('pt.b', 1)));
  });
});
