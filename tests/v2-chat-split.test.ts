import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifySentenceScript,
  createIncrementalSentenceSplitter,
  splitReplyIntoSentences,
} from '../lib/v2/chat/splitSentences';

describe('chat sentence splitter', () => {
  it('marks Arabic and mixed as eg, Latin as tl', () => {
    assert.equal(classifySentenceScript('Olá, tudo bem?'), 'tl');
    assert.equal(classifySentenceScript('إزيك؟'), 'eg');
    assert.equal(
      classifySentenceScript('à هنا زي "على" + الـ.'),
      'eg',
    );
  });

  it('splits finished replies in order', () => {
    const parts = splitReplyIntoSentences(
      'Vira à direita. هنا الـ à زي "على". Depois segue em frente!',
    );
    assert.equal(parts.length, 3);
    assert.equal(parts[0].lang, 'tl');
    assert.equal(parts[1].lang, 'eg');
    assert.equal(parts[2].lang, 'tl');
  });

  it('emits sentences incrementally while streaming', () => {
    const s = createIncrementalSentenceSplitter();
    assert.deepEqual(s.push('Vira à '), []);
    const first = s.push('direita. هنا ');
    assert.equal(first.length, 1);
    assert.equal(first[0].text, 'Vira à direita.');
    assert.equal(first[0].lang, 'tl');
    assert.deepEqual(s.push('الـ à زي "على".'), []);
    const second = s.flush();
    assert.equal(second.length, 1);
    assert.equal(second[0].lang, 'eg');
  });
});
