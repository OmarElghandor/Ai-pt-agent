import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveClockState } from '../lib/v2/library/player/resolveClockState';
import { SENHORIO_CHAMADA_FIXTURE } from '../lib/v2/library/fixtures/senhorioChamada';

const fixtureLines = SENHORIO_CHAMADA_FIXTURE.lines;

describe('resolveClockState LS1', () => {
  it('switches active speaker at the next line start even when lines overlap', () => {
    const lines = [
      {
        speaker: 'a',
        timing: { start: 0, end: 2.0 },
        tokens: [{ text: 'hi', start: 0, end: 2 }],
      },
      {
        speaker: 'b',
        timing: { start: 1.9, end: 3.0 }, // overlaps previous by 100ms
        tokens: [{ text: 'yo', start: 1.9, end: 3 }],
      },
    ];
    const before = resolveClockState(1.85, lines);
    assert.equal(before.activeSpeaker, 'a');
    assert.equal(before.lineIndex, 0);

    const atOverlap = resolveClockState(1.9, lines);
    assert.equal(atOverlap.activeSpeaker, 'b');
    assert.equal(atOverlap.lineIndex, 1);
    assert.equal(atOverlap.highlightSpeaker, 'b');
  });

  it('marks the 300ms backchannel as a short line', () => {
    const pois = fixtureLines.find((l) => l.tl === 'Pois.');
    assert.ok(pois);
    const mid = (pois!.timing.start + pois!.timing.end) / 2;
    const state = resolveClockState(mid, fixtureLines, {
      lastHighlightSpeaker: 'yassin',
    });
    assert.equal(state.isShortLine, true);
    assert.equal(state.activeSpeaker, 'carlos');
    // Short line keeps previous highlight speaker
    assert.equal(state.highlightSpeaker, 'yassin');
  });

  it('seek-equivalent time updates line, token and speaker together', () => {
    const line = fixtureLines[2]!; // setecentos
    const t = line.timing.start + 0.01;
    const state = resolveClockState(t, fixtureLines);
    assert.equal(state.lineIndex, 2);
    assert.equal(state.activeSpeaker, 'carlos');
    assert.equal(state.tokenIndex, 0);
    assert.equal(state.isShortLine, false);
  });

  it('pause keeps the last highlight speaker', () => {
    const state = resolveClockState(6.0, fixtureLines, {
      paused: true,
      lastHighlightSpeaker: 'carlos',
    });
    assert.equal(state.highlightSpeaker, 'carlos');
  });

  it('fixture landlord call moves carlos → yassin at line 1 start', () => {
    const before = resolveClockState(2.1, fixtureLines);
    assert.equal(before.activeSpeaker, 'carlos');
    const after = resolveClockState(2.2, fixtureLines);
    assert.equal(after.activeSpeaker, 'yassin');
    assert.equal(after.highlightSpeaker, 'yassin');
  });
});
