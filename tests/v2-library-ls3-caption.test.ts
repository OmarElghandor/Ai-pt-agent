import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  currentTokenIndexAt,
  starredTokenOnLine,
} from '../lib/v2/library/player/captionTokens';
import { SENHORIO_CHAMADA_FIXTURE } from '../lib/v2/library/fixtures/senhorioChamada';
import { resolveClockState } from '../lib/v2/library/player/resolveClockState';

describe('LS3 caption + transcript seek helpers', () => {
  it('underline token index follows token timings', () => {
    const line = SENHORIO_CHAMADA_FIXTURE.lines[2]!;
    const midSecond = line.tokens[1]!.start + 0.01;
    assert.equal(currentTokenIndexAt(midSecond, line.tokens), 1);
    assert.equal(
      currentTokenIndexAt(line.tokens[0]!.start, line.tokens),
      0,
    );
  });

  it('starred token is found on the despesas line', () => {
    const line = SENHORIO_CHAMADA_FIXTURE.lines[3]!;
    const starred = starredTokenOnLine(line.tokens);
    assert.ok(starred);
    assert.match(starred!.text, /despesas/i);
  });

  it('seeking to a line index lands on that speaker and line', () => {
    const lines = SENHORIO_CHAMADA_FIXTURE.lines;
    const t = lines[6]!.timing.start;
    const state = resolveClockState(t, lines);
    assert.equal(state.lineIndex, 6);
    assert.equal(state.activeSpeaker, 'yassin');
  });
});
