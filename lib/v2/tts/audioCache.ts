import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

function cacheDir(): string {
  return path.join(process.cwd(), 'data', 'v2-flashcard-audio');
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
  mkdirSync(cacheDir(), { recursive: true });
  const base = fileBase(cacheKey.trim());
  writeFileSync(`${base}.bin`, result.buffer);
  writeFileSync(`${base}.type`, result.contentType);
}