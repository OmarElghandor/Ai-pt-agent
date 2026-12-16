import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  flashcardAudioKey,
  parseFlashcardAudioKey,
} from '../lib/v2/tts/audioKeys';
import {
  readFlashcardAudioCache,
  storeFlashcardAudioCache,
} from '../lib/v2/tts/audioCache';
import { buildSentenceCardFace } from '../lib/v2/decks/sentenceCard';
import type { WorkDeckSentence } from '../lib/v2/decks/importWorkDeck';

describe('L6 · levels audio keys', () => {
  it('builds per-language item keys', () => {
    assert.equal(
      flashcardAudioKey('pt-PT', 'ugc.pt-PT.ola.phrase', 'sentence'),
      'audio.pt-PT.ugc.pt-PT.ola.phrase.sentence',
    );
    assert.equal(
      flashcardAudioKey('pt-PT', 'ugc.pt-PT.ola.phrase', 'word'),
      'audio.pt-PT.ugc.pt-PT.ola.phrase.word',
    );
  });

  it('round-trips parseFlashcardAudioKey', () => {
    const key = flashcardAudioKey('pt-PT', 'item', 'sentence');
    assert.deepEqual(parseFlashcardAudioKey(key), {
      lang: 'pt-PT',
      item_id: 'item',
      part: 'sentence',
    });
  });

  it('sentence face exposes playable tl for TTS', () => {
    const sentences: WorkDeckSentence[] = [
      {
        tl: 'Bom dia!',
        ar: 'صباح الخير',
        highlight: 'Bom',
        image: true,
      },
    ];
    const face = buildSentenceCardFace({
      lemma: 'bom dia',
      concept_en: 'good-morning',
      sentences,
      image_key_mode: 'scene',
    });
    assert.ok(face?.sentence_tl);
    assert.match(face!.sentence_tl, /Bom dia/);
  });

  it('stores and reads flashcard audio cache by key', () => {
    const prev = process.cwd();
    const prevVercel = process.env.VERCEL;
    delete process.env.VERCEL;
    delete process.env.AWS_LAMBDA_FUNCTION_NAME;
    const dir = mkdtempSync(join(tmpdir(), 'talkie-audio-'));
    process.chdir(dir);
    try {
      const key = flashcardAudioKey('pt-PT', 'x', 'word');
      assert.equal(readFlashcardAudioCache(key), null);
      storeFlashcardAudioCache(key, {
        buffer: Buffer.from('fake'),
        contentType: 'audio/mpeg',
      });
      const hit = readFlashcardAudioCache(key);
      assert.ok(hit);
      assert.equal(hit.contentType, 'audio/mpeg');
    } finally {
      process.chdir(prev);
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('on Vercel uses tmpdir and store never throws', () => {
    const prevVercel = process.env.VERCEL;
    const prevLambda = process.env.AWS_LAMBDA_FUNCTION_NAME;
    process.env.VERCEL = '1';
    delete process.env.AWS_LAMBDA_FUNCTION_NAME;
    const key = flashcardAudioKey('pt-PT', `vercel-tmp-${Date.now()}`, 'word');
    try {
      assert.doesNotThrow(() => {
        storeFlashcardAudioCache(key, {
          buffer: Buffer.from('vercel-fake'),
          contentType: 'audio/mpeg',
        });
      });
      const hit = readFlashcardAudioCache(key);
      assert.ok(hit);
      assert.equal(hit!.contentType, 'audio/mpeg');
      assert.equal(hit!.buffer.toString(), 'vercel-fake');
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevLambda === undefined) delete process.env.AWS_LAMBDA_FUNCTION_NAME;
      else process.env.AWS_LAMBDA_FUNCTION_NAME = prevLambda;
    }
  });

  it('treats /var/task cwd as serverless even without VERCEL env', () => {
    const prevVercel = process.env.VERCEL;
    const prevLambda = process.env.AWS_LAMBDA_FUNCTION_NAME;
    const realCwd = process.cwd;
    delete process.env.VERCEL;
    delete process.env.AWS_LAMBDA_FUNCTION_NAME;
    process.cwd = () => '/var/task';
    const key = flashcardAudioKey('pt-PT', `var-task-${Date.now()}`, 'word');
    try {
      assert.doesNotThrow(() => {
        storeFlashcardAudioCache(key, {
          buffer: Buffer.from('var-task-fake'),
          contentType: 'audio/mpeg',
        });
      });
      const hit = readFlashcardAudioCache(key);
      // Write to /var/task/data would fail silently; a hit means we used tmpdir.
      assert.ok(hit);
      assert.equal(hit!.buffer.toString(), 'var-task-fake');
    } finally {
      process.cwd = realCwd;
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevLambda === undefined) delete process.env.AWS_LAMBDA_FUNCTION_NAME;
      else process.env.AWS_LAMBDA_FUNCTION_NAME = prevLambda;
    }
  });
});