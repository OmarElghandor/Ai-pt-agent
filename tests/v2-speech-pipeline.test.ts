import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ARABIC_COACH_EG,
  MIN_SPEECH_DURATION_MS,
  PEAK_SILENCE_THRESHOLD,
  UNCLEAR_BEFORE_TYPE,
  classifySpeechResult,
  isMostlyArabic,
  isSilenceArtefact,
  nextUnclearState,
} from '../lib/v2/speech';

describe('v2 speech pipeline · silence artefacts', () => {
  it('flags empty and known Whisper silence strings', () => {
    assert.equal(isSilenceArtefact(''), true);
    assert.equal(isSilenceArtefact('   '), true);
    assert.equal(isSilenceArtefact('Obrigado.'), true);
    assert.equal(isSilenceArtefact('obrigado'), true);
    assert.equal(isSilenceArtefact('Legendas pelo Amara.'), true);
    assert.equal(isSilenceArtefact('Thanks for watching'), true);
  });

  it('allows real Portuguese', () => {
    assert.equal(isSilenceArtefact('Bom dia'), false);
    assert.equal(isSilenceArtefact('Queria um café, por favor.'), false);
  });
});

describe('v2 speech pipeline · classifySpeechResult', () => {
  it('marks short or silent recordings unclear (not an attempt)', () => {
    assert.equal(
      classifySpeechResult({
        durationMs: 400,
        peakLevel: 40,
        transcript: 'Bom dia',
        expectLang: 'pt',
      }).kind,
      'unclear',
    );
    assert.equal(
      classifySpeechResult({
        durationMs: 1200,
        peakLevel: PEAK_SILENCE_THRESHOLD - 1,
        transcript: 'Obrigado.',
        expectLang: 'pt',
      }).kind,
      'unclear',
    );
    assert.ok(MIN_SPEECH_DURATION_MS === 600);
  });

  it('marks empty and artefact transcripts unclear', () => {
    assert.equal(
      classifySpeechResult({
        durationMs: 1000,
        peakLevel: 20,
        transcript: '',
        expectLang: 'pt',
      }).reason,
      'empty',
    );
    assert.equal(
      classifySpeechResult({
        durationMs: 1000,
        peakLevel: 20,
        transcript: 'Obrigado.',
        expectLang: 'pt',
      }).reason,
      'artefact',
    );
  });

  it('asks for Portuguese on mostly Arabic when expectLang is pt', () => {
    const r = classifySpeechResult({
      durationMs: 1200,
      peakLevel: 30,
      transcript: 'صباح الخير',
      expectLang: 'pt',
    });
    assert.equal(r.kind, 'arabic');
    assert.equal(isMostlyArabic('صباح الخير'), true);
    assert.equal(ARABIC_COACH_EG.includes('بالبرتغالي'), true);
  });

  it('accepts a normal Portuguese transcript', () => {
    const r = classifySpeechResult({
      durationMs: 1200,
      peakLevel: 30,
      transcript: 'Bom dia!',
      expectLang: 'pt',
    });
    assert.equal(r.kind, 'ok');
  });

  it('does not flag Arabic when expectLang is any', () => {
    const r = classifySpeechResult({
      durationMs: 1200,
      peakLevel: 30,
      transcript: 'صباح الخير',
      expectLang: 'any',
    });
    assert.equal(r.kind, 'ok');
  });
});

describe('v2 speech pipeline · unclear counter → prefer typing', () => {
  it('offers typing after two unclear tries', () => {
    assert.deepEqual(nextUnclearState(0), { count: 1, preferType: false });
    assert.deepEqual(nextUnclearState(1), {
      count: 2,
      preferType: true,
    });
    assert.equal(UNCLEAR_BEFORE_TYPE, 2);
    assert.deepEqual(nextUnclearState(2), {
      count: 3,
      preferType: true,
    });
  });
});
