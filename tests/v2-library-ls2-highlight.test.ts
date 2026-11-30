import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveSpeakerHighlight } from '../lib/v2/library/player/speakerHighlight';

describe('resolveSpeakerHighlight LS2', () => {
  it('applies inactive dimming when not the highlight speaker', () => {
    const style = resolveSpeakerHighlight({
      speakerKey: 'yassin',
      highlightSpeaker: 'carlos',
      activeSpeaker: 'carlos',
      isShortLine: false,
      playing: true,
      reducedMotion: false,
    });
    assert.equal(style.mode, 'inactive');
    assert.equal(style.portraitOpacity, 0.55);
    assert.equal(style.grayscalePercent, 40);
    assert.equal(style.scale, 0.97);
    assert.equal(style.showRing, false);
    assert.equal(style.nameChipMuted, true);
  });

  it('short line only flashes the chip (no full highlight swap)', () => {
    const style = resolveSpeakerHighlight({
      speakerKey: 'carlos',
      highlightSpeaker: 'yassin',
      activeSpeaker: 'carlos',
      isShortLine: true,
      playing: true,
      reducedMotion: false,
    });
    assert.equal(style.mode, 'chipFlash');
    assert.equal(style.flashChip, true);
    assert.equal(style.showRing, false);
    assert.equal(style.showStrokes, false);
  });

  it('reduced motion removes pulse (and keeps ring on active)', () => {
    const style = resolveSpeakerHighlight({
      speakerKey: 'carlos',
      highlightSpeaker: 'carlos',
      activeSpeaker: 'carlos',
      isShortLine: false,
      playing: true,
      reducedMotion: true,
    });
    assert.equal(style.mode, 'active');
    assert.equal(style.showRing, true);
    assert.equal(style.pulseStrokes, false);
    assert.equal(style.scale, 1);
  });
});
