import {
  cacheDirectory,
  getInfoAsync,
  makeDirectoryAsync,
  writeAsStringAsync,
} from 'expo-file-system/legacy';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { apiFetch } from '../lib/api';
import { configureAudioSession } from '../audio/session';

let current: AudioPlayer | null = null;
let playGen = 0;

function ttsLang(targetLang: string): 'pt' | 'ar' {
  return targetLang.startsWith('pt') ? 'pt' : 'pt';
}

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

function cacheKeyFor(text: string, cacheKey?: string): string {
  const raw = cacheKey?.trim() || text;
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${(h >>> 0).toString(16)}.mp3`;
}

async function ttsFileUri(
  text: string,
  targetLang: string,
  cacheKey?: string,
): Promise<string> {
  const root = cacheDirectory;
  if (!root) throw new Error('cacheDirectory unavailable');
  const dir = `${root}az-tts/`;
  const info = await getInfoAsync(dir);
  if (!info.exists) await makeDirectoryAsync(dir, { intermediates: true });
  const dest = `${dir}${cacheKeyFor(text, cacheKey)}`;
  const existing = await getInfoAsync(dest);
  if (existing.exists && !existing.isDirectory) return dest;

  const res = await apiFetch('/api/tts', {
    method: 'POST',
    body: JSON.stringify({
      lang: ttsLang(targetLang),
      text,
      ...(cacheKey ? { cache_key: cacheKey } : {}),
    }),
  });
  if (!res.ok) throw new Error(`tts_${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  await writeAsStringAsync(dest, bytesToBase64(buf), { encoding: 'base64' });
  return dest;
}

export function stopCardAudio(): void {
  if (!current) return;
  try {
    current.pause();
    current.remove();
  } catch {
    // already released
  }
  current = null;
}

/** Speak target-language text. Never uses retired `say` transliteration. */
export async function playCardTts(opts: {
  text: string;
  targetLang?: string;
  cacheKey?: string;
  rate?: number;
}): Promise<void> {
  const text = opts.text.trim();
  if (!text) return;
  const gen = ++playGen;
  stopCardAudio();
  playGen = gen;
  await configureAudioSession('playback');
  const uri = await ttsFileUri(text, opts.targetLang ?? 'pt-PT', opts.cacheKey);
  if (gen !== playGen) return;
  const player = createAudioPlayer({ uri }, { downloadFirst: true });
  current = player;
  if (opts.rate && opts.rate !== 1) {
    try {
      player.setPlaybackRate(opts.rate);
    } catch {
      // rate optional
    }
  }
  player.play();
}
