/**
 * Generate + store chat filler audio (C2 / C1.2). Server-only — do not import
 * from client components or from `lib/v2/lessonChat` barrel (that pulls node:fs
 * via `@/lib/v2/images/storage`).
 */

import type { ChatScript, ChatScriptLine } from './types';

async function uploadAudioBuffer(
  key: string,
  buffer: Buffer,
): Promise<string | null> {
  const { cloudinaryConfigured } = await import('@/lib/v2/images/storage');
  if (!cloudinaryConfigured()) return null;
  try {
    const { v2: cloudinary } = await import('cloudinary');
    const result = await new Promise<{ secure_url?: string }>(
      (resolve, reject) => {
        cloudinary.uploader
          .upload_stream(
            {
              folder: 'az-talkie/v2/chat-audio',
              public_id: key.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120),
              resource_type: 'video', // Cloudinary stores audio under video
              overwrite: true,
            },
            (err, res) => {
              if (err || !res) reject(err ?? new Error('empty upload'));
              else resolve(res);
            },
          )
          .end(buffer);
      },
    );
    return result.secure_url ?? null;
  } catch {
    return null;
  }
}

async function defaultFetchTts(
  text: string,
  lang: 'ar' | 'pt',
): Promise<Buffer | null> {
  try {
    const { speakSegment } = await import('@/lib/tts');
    const result = await speakSegment({
      text,
      lang: lang === 'ar' ? 'ar' : 'pt',
      speaker: lang === 'ar' ? 'Sarah' : undefined,
    });
    return result.buffer;
  } catch {
    return null;
  }
}

/** Optional: bake one Egyptian line. Returns URL or null. */
export async function storeChatLineAudio(opts: {
  day: number;
  transitionKey: string;
  eg: string;
  fetchTts?: (text: string, lang: 'ar' | 'pt') => Promise<Buffer | null>;
}): Promise<string | null> {
  if (!opts.eg.trim()) return null;
  const fetchTts = opts.fetchTts ?? defaultFetchTts;
  const buf = await fetchTts(opts.eg, 'ar');
  if (!buf) return null;
  const key = `d${opts.day}_${opts.transitionKey}`;
  return uploadAudioBuffer(key, buf);
}

/**
 * Fill `audio_url` on kept chat_script lines. Soft: failures leave the line
 * without audio (session falls back to live TTS).
 */
export async function bakeChatScriptAudio(opts: {
  day: number;
  script: ChatScript;
  fetchTts?: (text: string, lang: 'ar' | 'pt') => Promise<Buffer | null>;
}): Promise<ChatScript> {
  const out: ChatScript = { ...opts.script };
  const entries = Object.entries(out);
  for (const [key, line] of entries) {
    if (!line?.eg?.trim()) continue;
    if (line.audio_url) continue;
    const url = await storeChatLineAudio({
      day: opts.day,
      transitionKey: key,
      eg: line.eg,
      fetchTts: opts.fetchTts,
    });
    if (url) {
      const next: ChatScriptLine = { ...line, audio_url: url };
      out[key] = next;
    }
  }
  return out;
}
