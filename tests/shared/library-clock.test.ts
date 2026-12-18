import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  findLineIndexAtTime,
  resolveClockState,
} from '../../packages/shared/src/library/clock.ts';

const lines = [
  { speaker: 'a', timing: { start: 0, end: 2 } },
  { speaker: 'b', timing: { start: 2, end: 5 } },
  { speaker: 'a', timing: { start: 5, end: 5.3 }, backchannel: true },
];

describe('library resolveClockState', () => {
  it('tracks active line and speaker', () => {
    const s = resolveClockState(2.5, lines);
    assert.equal(s.lineIndex, 1);
    assert.equal(s.activeSpeaker, 'b');
    assert.equal(s.highlightSpeaker, 'b');
  });

  it('keeps prior highlight on short backchannel', () => {
    const s = resolveClockState(5.1, lines, {
      lastHighlightSpeaker: 'b',
    });
    assert.equal(s.lineIndex, 2);
    assert.equal(s.isShortLine, true);
    assert.equal(s.highlightSpeaker, 'b');
  });

  it('findLineIndexAtTime returns last started line', () => {
    assert.equal(findLineIndexAtTime(4, lines), 1);
    assert.equal(findLineIndexAtTime(0, lines), 0);
  });
});
