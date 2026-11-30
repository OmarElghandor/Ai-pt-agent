import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assertCastVoices,
  assignPoolVoices,
  clearVoiceMetaCache,
  resolveLearnerVoiceKey,
  resolveVoice,
  loadVoiceMetaFromDisk,
} from '../lib/v2/library/voiceResolve';

describe('library voices from env', () => {
  it('missing env → status missing (never throws)', () => {
    clearVoiceMetaCache();
    const env = {} as NodeJS.ProcessEnv;
    const r = resolveVoice('carlos', { env });
    assert.equal(r.status, 'missing');
    assert.equal(r.voiceId, null);
    assert.equal(r.envKey, 'LIBRARY_VOICE_CARLOS');
  });

  it('set env flips status to set', () => {
    clearVoiceMetaCache();
    const env = { LIBRARY_VOICE_CARLOS: 'el_abc123' } as NodeJS.ProcessEnv;
    const r = resolveVoice('carlos', { env });
    assert.equal(r.status, 'set');
    assert.equal(r.voiceId, 'el_abc123');
  });

  it('a pool voice is never assigned twice in one episode', () => {
    clearVoiceMetaCache();
    const meta = loadVoiceMetaFromDisk();
    const assigned = assignPoolVoices(
      [
        { gender: 'm', slot: 'a' },
        { gender: 'm', slot: 'b' },
        { gender: 'f', slot: 'c' },
      ],
      { meta },
    );
    const keys = Object.values(assigned);
    assert.equal(new Set(keys).size, keys.length);
  });

  it('learner uses learner_f when profile gender is female', () => {
    assert.equal(resolveLearnerVoiceKey('f'), 'learner_f');
    assert.equal(resolveLearnerVoiceKey('m'), 'yassin');
    assert.equal(resolveLearnerVoiceKey(null), 'yassin');
  });

  it('assertCastVoices lists missing keys', () => {
    clearVoiceMetaCache();
    const { ok, missing } = assertCastVoices(['carlos', 'yassin'], {
      env: { LIBRARY_VOICE_CARLOS: 'x' } as NodeJS.ProcessEnv,
    });
    assert.equal(ok, false);
    assert.deepEqual(missing, ['yassin']);
  });

  it('voices.json includes duarte and teresa', () => {
    clearVoiceMetaCache();
    const keys = loadVoiceMetaFromDisk().map((m) => m.key);
    assert.ok(keys.includes('duarte'));
    assert.ok(keys.includes('teresa'));
  });
});
