import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Lambda/Vercel app root is read-only; cwd `/var/task` is the reliable signal. */
function isServerlessReadonlyFs(): boolean {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) return true;
  const cwd = process.cwd();
  return cwd === '/var/task' || cwd.startsWith('/var/task/');
}

/** Writable root: /tmp on serverless; local data/ otherwise. */
function audioCacheRoot(): string {
  if (isServerlessReadonlyFs()) {
    return path.join(os.tmpdir(), 'a-z-talkie-audio');
  }
  return path.join(process.cwd(), 'data');
}

function cacheDir(): string {
  return path.join(audioCacheRoot(), 'v2-flashcard-audio');
}

function fileBase(cacheKey: string): string {
  const hash = createHash('sha256').update(cacheKey).digest('hex');
  return path.join(cacheDir(), hash);
}

export function readFlashcardAudioCache(
  cacheKey: string,
): { buffer: Buffer; contentType: string } | null {
  const base = fileBase(cacheKey.trim());
  if (!existsSync(`${base}.bin`) || !existsSync(`${base}.type`)) return null;
  return {
    buffer: readFileSync(`${base}.bin`),
    contentType: readFileSync(`${base}.type`, 'utf8'),
  };
}

export function storeFlashcardAudioCache(
  cacheKey: string,
  result: { buffer: Buffer; contentType: string },
): void {
  try {
    mkdirSync(cacheDir(), { recursive: true });
    const base = fileBase(cacheKey.trim());
    writeFileSync(`${base}.bin`, result.buffer);
    writeFileSync(`${base}.type`, result.contentType);
  } catch (err) {
    console.warn('[flashcard-audio-cache] store failed (audio still returned)', err);
  }
}
