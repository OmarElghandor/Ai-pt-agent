import { createHash } from 'node:crypto';
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  unlinkSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseTaggedMessage, segmentTtsText } from './parseTaggedMessage';
import { speakSegment, TTSNotConfiguredError } from './tts';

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

function openerAudioDir(): string {
  return path.join(audioCacheRoot(), 'opener-audio');
}

function fileBase(lang: string, text: string): string {
  const hash = createHash('sha256').update(`${lang}\0${text}`).digest('hex');
  return path.join(openerAudioDir(), hash);
}

/** Remove disk cache for one lang+text pair (dev regenerate menu). */
export function clearCachedAudio(lang: string, text: string): boolean {
  const base = fileBase(lang, text.trim());
  let removed = false;
  for (const ext of ['.bin', '.type'] as const) {
    const p = `${base}${ext}`;
    if (existsSync(p)) {
      unlinkSync(p);
      removed = true;
    }
  }
  return removed;
}

/** Clear cache entries for many texts; returns how many pairs were removed. */
export function clearCachedAudioForTexts(
  entries: Array<{ lang: string; text: string }>,
): number {
  let n = 0;
  for (const e of entries) {
    if (clearCachedAudio(e.lang, e.text)) n += 1;
  }
  return n;
}

export function readCachedAudio(
  lang: string,
  text: string,
): { buffer: Buffer; contentType: string } | null {
  const base = fileBase(lang, text.trim());
  if (!existsSync(`${base}.bin`) || !existsSync(`${base}.type`)) return null;
  return {
    buffer: readFileSync(`${base}.bin`),
    contentType: readFileSync(`${base}.type`, 'utf8'),
  };
}

export function storeCachedAudio(
  lang: string,
  text: string,
  result: { buffer: Buffer; contentType: string },
): void {
  try {
    mkdirSync(openerAudioDir(), { recursive: true });
    const base = fileBase(lang, text.trim());
    writeFileSync(`${base}.bin`, result.buffer);
    writeFileSync(`${base}.type`, result.contentType);
  } catch (err) {
    console.warn('[opener-audio] store failed (audio still returned)', err);
  }
}

/** Generate opener audio once. Failures stay quiet so the reply still appears. */
export async function warmTaggedAudio(tagged: string): Promise<void> {
  const segments = parseTaggedMessage(tagged).filter((seg) => seg.text.trim() && !seg.pending);
  await Promise.all(
    segments.map(async (seg) => {
      const text = segmentTtsText(seg);
      if (!text || readCachedAudio(seg.lang, text)) return;
      try {
        const result = await speakSegment({ lang: seg.lang, text });
        storeCachedAudio(seg.lang, text, result);
      } catch (err) {
        if (!(err instanceof TTSNotConfiguredError)) {
          console.warn('[opener-audio]', err);
        }
      }
    }),
  );
}
