import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  buildNativeRecordingOptions,
  normalizeFileUri,
  normalizeMeteringLevel,
  shouldBypassSilenceMetering,
} from '../../apps/mobile/src/audio/recordingOptions';
import { isSilenceArtefact } from '../../packages/shared/src/speech/classify';

const root = process.cwd();

function readJson(rel: string): Record<string, string> {
  return JSON.parse(readFileSync(join(root, rel), 'utf8')) as Record<
    string,
    string
  >;
}

const SAMPLE_PRESET = {
  extension: '.m4a',
  sampleRate: 44100,
  numberOfChannels: 1,
  bitRate: 64000,
  isMeteringEnabled: true,
  ios: {
    outputFormat: 'aac ',
    audioQuality: 96,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  android: {
    outputFormat: 'mpeg4',
    audioEncoder: 'aac',
  },
  web: {
    mimeType: 'audio/webm',
    bitsPerSecond: 64000,
  },
};

describe('mobile mic · buildNativeRecordingOptions', () => {
  it('flattens ios audioQuality and outputFormat to top level', () => {
    const out = buildNativeRecordingOptions(SAMPLE_PRESET, 'ios');
    assert.equal(out.audioQuality, 96);
    assert.equal(out.outputFormat, 'aac ');
    assert.equal(out.sampleRate, 44100);
    assert.equal(out.numberOfChannels, 1);
    assert.equal(out.bitRate, 64000);
    assert.equal(out.isMeteringEnabled, true);
    assert.equal('ios' in out, false);
    assert.equal('android' in out, false);
  });

  it('flattens android outputFormat and audioEncoder to top level', () => {
    const out = buildNativeRecordingOptions(SAMPLE_PRESET, 'android');
    assert.equal(out.outputFormat, 'mpeg4');
    assert.equal(out.audioEncoder, 'aac');
    assert.equal(out.sampleRate, 44100);
    assert.equal(out.numberOfChannels, 1);
    assert.equal(out.bitRate, 64000);
    assert.equal(out.isMeteringEnabled, true);
    assert.equal('ios' in out, false);
    assert.equal('android' in out, false);
  });

  it('flattens web options to top level', () => {
    const out = buildNativeRecordingOptions(SAMPLE_PRESET, 'web');
    assert.equal(out.mimeType, 'audio/webm');
    assert.equal(out.bitsPerSecond, 64000);
    assert.equal('ios' in out, false);
    assert.equal('android' in out, false);
  });
});

describe('mobile mic · normalizeMeteringLevel & normalizeFileUri', () => {
  it('ignores invalid and Android -160 dB priming ticks', () => {
    assert.equal(normalizeMeteringLevel(undefined), null);
    assert.equal(normalizeMeteringLevel(null), null);
    assert.equal(normalizeMeteringLevel(Number.NaN), null);
    assert.equal(normalizeMeteringLevel(-160), null);
    assert.equal(normalizeMeteringLevel(-159.5), null);
  });

  it('clamps dB values into [0, 1]', () => {
    assert.equal(normalizeMeteringLevel(-80), 0);
    assert.equal(normalizeMeteringLevel(-55), 0);
    assert.equal(normalizeMeteringLevel(-30), 0.5);
    assert.equal(normalizeMeteringLevel(-5), 1);
    assert.equal(normalizeMeteringLevel(0), 1);
  });

  it('prepends file:// when given a raw filesystem path', () => {
    assert.equal(
      normalizeFileUri('/data/user/0/app/cache/Audio/rec.m4a'),
      'file:///data/user/0/app/cache/Audio/rec.m4a',
    );
    assert.equal(
      normalizeFileUri('file:///var/mobile/rec.m4a'),
      'file:///var/mobile/rec.m4a',
    );
    assert.equal(normalizeFileUri('   '), '');
  });
});

describe('mobile mic · Whisper silence bypass', () => {
  it('bypasses metering silence rejection when Whisper returns real speech', () => {
    assert.equal(
      shouldBypassSilenceMetering('Bom dia, tudo bem?', isSilenceArtefact),
      true,
    );
    assert.equal(
      shouldBypassSilenceMetering('إيه أخبارك؟', isSilenceArtefact),
      true,
    );
  });

  it('does not bypass metering for empty or artefact transcripts', () => {
    assert.equal(shouldBypassSilenceMetering('', isSilenceArtefact), false);
    assert.equal(shouldBypassSilenceMetering('   ', isSilenceArtefact), false);
    assert.equal(
      shouldBypassSilenceMetering('Obrigado.', isSilenceArtefact),
      false,
    );
    assert.equal(
      shouldBypassSilenceMetering('Legendas pelo Amara.', isSilenceArtefact),
      false,
    );
  });
});

describe('mobile mic · shared i18n key parity', () => {
  it('defines all new talk mic keys in both ar-EG and en', () => {
    const ar = readJson('packages/shared/i18n/ar-EG/talk.json');
    const en = readJson('packages/shared/i18n/en/talk.json');
    for (const key of [
      'tapToSpeak',
      'preparingMic',
      'recordingTapToSend',
      'recordingArabicTapToSend',
      'cancelRecording',
      'openSettings',
    ]) {
      assert.ok(ar[key]?.trim(), `missing ar-EG talk.${key}`);
      assert.ok(en[key]?.trim(), `missing en talk.${key}`);
    }
  });

  it('defines all new practice mic keys in both ar-EG and en', () => {
    const ar = readJson('packages/shared/i18n/ar-EG/practice.json');
    const en = readJson('packages/shared/i18n/en/practice.json');
    for (const key of ['tapToTalk', 'tapToSend']) {
      assert.ok(ar[key]?.trim(), `missing ar-EG practice.${key}`);
      assert.ok(en[key]?.trim(), `missing en practice.${key}`);
    }
  });
});
