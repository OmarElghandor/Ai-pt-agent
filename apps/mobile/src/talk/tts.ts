import {
  cacheDirectory,
  getInfoAsync,
  makeDirectoryAsync,
  writeAsStringAsync,
} from 'expo-file-system/legacy';
import {
  createAudioPlayer,
  type AudioPlayer,
  type AudioStatus,
} from 'expo-audio';
import type { ChatLine } from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { configureAudioSession } from '../audio/session';

let current: AudioPlayer | null = null;
let playGen = 0;

function bytesToBase64(bytes: Uint8Array): string {
  const chars =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += chars[a >> 2];
    out += chars[((a & 3) << 4) | ((b ?? 0) >> 4)];
    out += b === undefined ? '=' : chars[((b & 15) << 2) | ((c ?? 0) >> 6)];
    out += c === undefined ? '=' : chars[c & 63];
  }
  return out;
}

function cacheKeyFor(
  text: string,
  lang: 'pt' | 'ar',
  cacheKey?: string,
  voice?: string,
): string {
  const raw = `${lang}:${voice ?? ''}:${cacheKey?.trim() || text}`;
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `talk_${(h >>> 0).toString(16)}.mp3`;
}

async function ttsFileUri(
  text: string,
  lang: 'pt' | 'ar',
  cacheKey?: string,
  voice?: string,
): Promise<string> {
  const root = cacheDirectory;
  if (!root) throw new Error('cacheDirectory unavailable');
  const dir = `${root}az-tts/`;
  const info = await getInfoAsync(dir);
  if (!info.exists) await makeDirectoryAsync(dir, { intermediates: true });
  const dest = `${dir}${cacheKeyFor(text, lang, cacheKey, voice)}`;
  const existing = await getInfoAsync(dest);
  if (existing.exists && !existing.isDirectory) return dest;

  const res = await apiFetch('/api/tts', {
    method: 'POST',
    body: JSON.stringify({
      lang,
      text,
      ...(cacheKey ? { cache_key: cacheKey } : {}),
      ...(voice ? { voice } : {}),
    }),
  });
  if (!res.ok) throw new Error(`tts_${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  await writeAsStringAsync(dest, bytesToBase64(buf), { encoding: 'base64' });
  return dest;
}

export function stopTalkTts(): void {
  playGen += 1;
  if (!current) return;
  try {
    current.pause();
    current.remove();
  } catch {
    // already released
  }
  current = null;
}

function playUri(uri: string, gen: number, rate: number): Promise<void> {
  return new Promise((resolve) => {
    if (gen !== playGen) {
      resolve();
      return;
    }
    try {
      current?.pause();
      current?.remove();
    } catch {
      /* ignore */
    }
    const player = createAudioPlayer({ uri }, { downloadFirst: true });
    current = player;
    if (rate !== 1) {
      try {
        player.setPlaybackRate(rate);
      } catch {
        /* optional */
      }
    }
    const sub = player.addListener(
      'playbackStatusUpdate',
      (status: AudioStatus) => {
        if (gen !== playGen) {
          sub.remove();
          resolve();
          return;
        }
        if (status.didJustFinish || status.error) {
          sub.remove();
          resolve();
        }
      },
    );
    player.play();
  });
}

/** Speak one target or helper line. Never uses retired `say` transliteration. */
export async function playTalkTts(opts: {
  text: string;
  lang?: 'pt' | 'ar';
  cacheKey?: string;
  rate?: number;
  voice?: string;
}): Promise<void> {
  const text = opts.text.trim();
  if (!text) return;
  const gen = ++playGen;
  await configureAudioSession('playback');
  const uri = await ttsFileUri(
    text,
    opts.lang ?? 'pt',
    opts.cacheKey,
    opts.voice,
  );
  if (gen !== playGen) return;
  await playUri(uri, gen, opts.rate ?? 1);
}

/** Play mixed chat lines in order: Portuguese spans then Egyptian spans. */
export async function playTalkLines(
  lines: ChatLine[],
  opts?: { rate?: number },
): Promise<void> {
  const gen = playGen + 1;
  for (const line of lines) {
    for (const span of line.spans) {
      const text = span.text.trim();
      if (!text) continue;
      if (gen !== playGen + 1 && playGen !== gen) {
        /* playTalkTts bumps gen; stopTalkTts also bumps */
      }
      await playTalkTts({
        text,
        lang: span.kind === 'pt' ? 'pt' : 'ar',
        rate: opts?.rate,
      });
    }
  }
}
