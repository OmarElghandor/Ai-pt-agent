import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertAudioVoicesReady } from '../lib/v2/library/audio';
import { normalizeDelivery } from '../lib/v2/library/deliveryAudio';
import { beatTemplateFor } from '../lib/v2/library/formatBeats';
import {
  checkScript,
  normalizeLine,
  type ScriptCheckContext,
} from '../lib/v2/library/scriptChecks';
import { estimateAudioLines } from '../lib/v2/library/audio';
import { mapCharTimingsToTokens } from '../lib/v2/library/elevenlabs';
import { assertCastVoices } from '../lib/v2/library/voiceResolve';

const baseLines = Array.from({ length: 16 }, (_, i) => ({
  speaker: i % 2 === 0 ? 'yassin' : 'carlos',
  tl: `linha ${i}`,
  ar: `معنى ${i}`,
  scene: 1,
  moment: '',
  beat: Math.min(5, Math.floor(i / 3) + 1),
  delivery: 'neutral' as const,
}));

const ctx: ScriptCheckContext = {
  cast_keys: ['yassin', 'carlos'],
  moments: [],
  target_level: 1,
  format: 'phone_call',
};

describe('Phase 4 · script 14e checks', () => {
  it('unknown delivery becomes neutral', () => {
    const line = normalizeLine({
      speaker: 'yassin',
      tl: 'olá',
      ar: 'مرحبا',
      scene: 1,
      moment: '',
      delivery: 'yelling',
    });
    assert.ok(line);
    assert.equal(line!.delivery, 'neutral');
    assert.equal(normalizeDelivery('excited'), 'excited');
  });

  it('beat order warning when beats go backwards', () => {
    const lines = baseLines.map((l, i) =>
      i === 10 ? { ...l, beat: 1 } : l,
    );
    const r = checkScript(
      { title_tl: 't', title_ar: 'ع', lines, notes: [] },
      ctx,
    );
    assert.ok(r.ok);
    assert.ok(r.warnings.some((w) => w.code === 'beat_order'));
  });

  it('level-1 interruption gets a warning', () => {
    const lines = baseLines.map((l, i) =>
      i === 4 ? { ...l, cut: true, tl: 'espera—' } : l,
    );
    const r = checkScript(
      { title_tl: 't', title_ar: 'ع', lines, notes: [] },
      { ...ctx, target_level: 1 },
    );
    assert.ok(r.warnings.some((w) => w.code === 'interruption_cap'));
  });

  it('format select prefills phone_call beat template', () => {
    const beats = beatTemplateFor('phone_call');
    assert.equal(beats.length, 5);
    assert.match(beats[0]!, /Ring and answer/i);
  });
});

describe('Phase 4 · voice-gated audio', () => {
  it('missing voices block with zero API calls', () => {
    const gate = assertAudioVoicesReady(['carlos', 'yassin'], {
      env: {} as NodeJS.ProcessEnv,
      requireApiKey: true,
    });
    assert.equal(gate.ok, false);
    assert.ok(gate.missing.includes('carlos'));
    assert.ok(gate.missing.includes('yassin'));
    assert.equal(gate.apiKeyMissing, true);
    assert.match(gate.message ?? '', /missing voices/);
  });

  it('unchanged rebuild estimate costs 0 for ready lines', () => {
    const est = estimateAudioLines([
      { tl: 'ola', audio_key: 'x', audio_stale: false },
      { tl: 'mundo', audio_key: 'y', audio_stale: false },
    ]);
    assert.equal(est.build_chars, 0);
  });

  it('tokens get start and end', () => {
    const mapped = mapCharTimingsToTokens(
      'ab',
      [{ surface: 'ab' }],
      ['a', 'b'],
      [0, 0.1],
      [0.1, 0.2],
    );
    assert.equal(mapped.length, 1);
    assert.equal(mapped[0]!.start, 0);
    assert.equal(mapped[0]!.end, 0.2);
  });

  it('publish refuses when cast env voices missing', () => {
    const { ok, missing } = assertCastVoices(['carlos'], {
      env: {} as NodeJS.ProcessEnv,
    });
    assert.equal(ok, false);
    assert.deepEqual(missing, ['carlos']);
  });
});
