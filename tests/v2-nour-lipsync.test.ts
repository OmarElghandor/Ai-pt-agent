import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  easeMouthClosed,
  fakeMouthAt,
  isNourVoiceId,
  mouthFromRms,
  pipelineMouthShouldTalk,
  rmsFromTimeDomain,
  smoothMouth,
} from '../components/v2/chat/nourLipSync';

describe('nour lip sync mapping', () => {
  it('treats silence as a closed mouth', () => {
    const silence = new Uint8Array(32).fill(128);
    assert.equal(rmsFromTimeDomain(silence), 0);
    assert.equal(mouthFromRms(0), 0);
    assert.equal(mouthFromRms(0.01), 0);
  });

  it('maps normal speech RMS into roughly 40–90', () => {
    const mouth = mouthFromRms(0.12);
    assert.ok(mouth >= 40 && mouth <= 90, `got ${mouth}`);
  });

  it('attacks faster than it releases', () => {
    const up = smoothMouth(10, 80);
    const down = smoothMouth(80, 10);
    assert.ok(up - 10 > 80 - down);
  });

  it('eases the mouth closed in about 150 ms', () => {
    let value = 80;
    value = easeMouthClosed(value, 75);
    assert.ok(value > 0 && value < 80);
    value = easeMouthClosed(value, 80);
    assert.equal(value, 0);
  });

  it('keeps the fake pattern in a speaking range', () => {
    const a = fakeMouthAt(0);
    const b = fakeMouthAt(90);
    assert.ok(a >= 38 && a <= 80);
    assert.ok(b >= 38 && b <= 80);
    assert.notEqual(a, b);
  });

  it('recognises Nour voice ids', () => {
    assert.equal(isNourVoiceId('pt-PT-RaquelNeural'), true);
    assert.equal(isNourVoiceId('Sarah'), true);
    assert.equal(isNourVoiceId('pt-PT-DuarteNeural'), false);
  });

  it('opens the mouth only while captions reveal the playing line', () => {
    const playing = { lineIndex: 2, kind: 'eg' as const };
    const reveal = { lineIndex: 2, showAll: false };
    assert.equal(
      pipelineMouthShouldTalk({
        speaking: true,
        playing,
        reveal,
        lipSync: 'all',
      }),
      true,
    );
    assert.equal(
      pipelineMouthShouldTalk({
        speaking: true,
        playing,
        reveal: { lineIndex: 2, showAll: true },
        lipSync: 'all',
      }),
      false,
    );
    assert.equal(
      pipelineMouthShouldTalk({
        speaking: true,
        playing,
        reveal: { lineIndex: 1, showAll: false },
        lipSync: 'all',
      }),
      false,
    );
    assert.equal(
      pipelineMouthShouldTalk({
        speaking: false,
        playing,
        reveal,
        lipSync: 'all',
      }),
      false,
    );
    assert.equal(
      pipelineMouthShouldTalk({
        speaking: true,
        playing: { lineIndex: 2, kind: 'pt' },
        reveal,
        lipSync: 'nour-eg',
      }),
      false,
    );
    assert.equal(
      pipelineMouthShouldTalk({
        speaking: true,
        playing,
        reveal,
        lipSync: 'nour-eg',
      }),
      true,
    );
  });
});
