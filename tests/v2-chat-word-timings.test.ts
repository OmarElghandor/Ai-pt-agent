import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyLeadingTrim,
  estimateWordTimingsFromDuration,
  mapAzureBoundariesToDisplayWords,
  splitDisplayWords,
  wordIndexAtOffset,
} from '../lib/v2/chat/wordTimings';
import { spanRevealState } from '../components/v2/chat/SpokenText';

describe('splitDisplayWords', () => {
  it('keeps trailing whitespace on each token', () => {
    assert.deepEqual(splitDisplayWords('Olá amigo '), ['Olá ', 'amigo ']);
    assert.deepEqual(splitDisplayWords('الـ دي'), ['الـ ', 'دي']);
  });
});

describe('estimateWordTimingsFromDuration', () => {
  it('allocates time by character length', () => {
    const words = estimateWordTimingsFromDuration('aa b', 300);
    assert.equal(words.length, 2);
    assert.equal(words[0]!.offsetMs, 0);
    // "aa" weight 2, "b" weight 1 → 200 + 100
    assert.ok(Math.abs(words[0]!.durationMs - 200) < 0.01);
    assert.ok(Math.abs(words[1]!.offsetMs - 200) < 0.01);
    assert.ok(Math.abs(words[1]!.durationMs - 100) < 0.01);
  });

  it('handles empty / zero duration', () => {
    assert.deepEqual(estimateWordTimingsFromDuration('', 100), []);
    const z = estimateWordTimingsFromDuration('hi', 0);
    assert.equal(z.length, 1);
    assert.equal(z[0]!.offsetMs, 0);
  });
});

describe('mapAzureBoundariesToDisplayWords', () => {
  it('maps 1:1 when counts match and subtracts leading trim', () => {
    const words = mapAzureBoundariesToDisplayWords(
      'Olá amigo',
      [
        { text: 'Olá', offsetMs: 50, durationMs: 100 },
        { text: 'amigo', offsetMs: 160, durationMs: 120 },
      ],
      300,
      50,
    );
    assert.equal(words.length, 2);
    assert.equal(words[0]!.offsetMs, 0);
    assert.equal(words[1]!.offsetMs, 110);
  });

  it('falls back to estimate when no boundaries', () => {
    const words = mapAzureBoundariesToDisplayWords('a b', [], 200, 0);
    assert.equal(words.length, 2);
    assert.equal(words[0]!.offsetMs, 0);
  });
});

describe('applyLeadingTrim', () => {
  it('clamps at zero', () => {
    const out = applyLeadingTrim(
      [{ text: 'a', offsetMs: 30, durationMs: 40 }],
      50,
    );
    assert.equal(out[0]!.offsetMs, 0);
  });
});

describe('wordIndexAtOffset', () => {
  it('returns current word for mid-clip offsets', () => {
    const words = [
      { text: 'a ', offsetMs: 0, durationMs: 100 },
      { text: 'b', offsetMs: 100, durationMs: 100 },
    ];
    assert.deepEqual(wordIndexAtOffset(words, 50), {
      revealedThrough: 0,
      current: 0,
    });
    assert.deepEqual(wordIndexAtOffset(words, 150), {
      revealedThrough: 1,
      current: 1,
    });
    assert.deepEqual(wordIndexAtOffset(words, -1), {
      revealedThrough: -1,
      current: -1,
    });
  });
});

describe('spanRevealState', () => {
  it('hides future spans and shows completed ones fully', () => {
    const reveal = {
      lineIndex: 0,
      spanIndex: 1,
      wordThrough: 0,
      wordCurrent: 0,
      showAll: false,
    };
    assert.equal(spanRevealState(0, 0, reveal).showAllWords, true);
    assert.equal(spanRevealState(0, 0, reveal).visible, true);
    assert.equal(spanRevealState(0, 1, reveal).visible, true);
    assert.equal(spanRevealState(0, 1, reveal).wordThrough, 0);
    assert.equal(spanRevealState(0, 2, reveal).visible, false);
  });

  it('forceFull / showAll reveals everything', () => {
    assert.equal(spanRevealState(0, 0, null, true).showAllWords, true);
    assert.equal(
      spanRevealState(0, 3, {
        lineIndex: 0,
        spanIndex: 0,
        wordThrough: 0,
        wordCurrent: 0,
        showAll: true,
      }).visible,
      true,
    );
  });
});
