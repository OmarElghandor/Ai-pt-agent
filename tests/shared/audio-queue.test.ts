import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  advanceQueue,
  createAudioQueue,
  headPlayDecision,
  markPrefetch,
  orderSegmentsForPlayback,
  shouldNotBlockOn,
  type AudioQueueItem,
} from '../../packages/shared/src/audio/queue.ts';
import {
  classifySpeechResult,
  meteringDbToPeakLevel,
} from '../../packages/shared/src/speech/classify.ts';

function item(
  id: string,
  kind: AudioQueueItem['kind'],
  url = `https://cdn.example/${id}.m4a`,
): AudioQueueItem {
  return { id, kind, url };
}

describe('MB4 · audio queue', () => {
  it('orders target before helper while keeping stable order within kind', () => {
    const ordered = orderSegmentsForPlayback([
      item('h1', 'helper'),
      item('t1', 'target'),
      item('h2', 'helper'),
      item('t2', 'target'),
      item('ui', 'ui'),
    ]);
    assert.deepEqual(
      ordered.map((x) => x.id),
      ['t1', 't2', 'h1', 'h2', 'ui'],
    );
  });

  it('prefetches in parallel but only waits on the head', () => {
    let state = createAudioQueue([
      item('t1', 'target'),
      item('h1', 'helper'),
    ]);
    assert.equal(shouldNotBlockOn(state, 'h1'), true);
    assert.equal(shouldNotBlockOn(state, 't1'), false);

    // Helper finishes first — must not force play of helper ahead of target.
    state = markPrefetch(state, 'h1', {
      ok: true,
      playUri: 'file://h1.m4a',
    });
    assert.equal(headPlayDecision(state).action, 'wait');

    state = markPrefetch(state, 't1', {
      ok: true,
      playUri: 'file://t1.m4a',
    });
    const d = headPlayDecision(state);
    assert.equal(d.action, 'play');
    if (d.action === 'play') {
      assert.equal(d.item.id, 't1');
      assert.equal(d.playUri, 'file://t1.m4a');
    }
  });

  it('skips failed head and advances to the next ready segment', () => {
    let state = createAudioQueue([
      item('t1', 'target'),
      item('h1', 'helper'),
    ]);
    state = markPrefetch(state, 't1', { ok: false, error: '404' });
    state = markPrefetch(state, 'h1', {
      ok: true,
      playUri: 'file://h1.m4a',
    });
    assert.equal(headPlayDecision(state).action, 'skip');
    state = advanceQueue(state);
    const d = headPlayDecision(state);
    assert.equal(d.action, 'play');
    if (d.action === 'play') assert.equal(d.item.id, 'h1');
  });
});

describe('MB4 · speech metering map', () => {
  it('maps quiet dB metering below the silence threshold', () => {
    assert.equal(meteringDbToPeakLevel(-55), 0);
    assert.ok((meteringDbToPeakLevel(-20) ?? 0) > 6);
    assert.equal(
      classifySpeechResult({
        durationMs: 1200,
        peakLevel: meteringDbToPeakLevel(-55),
        transcript: 'Bom dia',
        expectLang: 'pt',
      }).kind,
      'unclear',
    );
  });
});
