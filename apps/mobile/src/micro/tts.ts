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
import { apiFetch } from '../lib/api';
import { configureAudioSession } from '../audio/session';

let current: AudioPlayer | null = null;
let playGen = 0;
let pendingResolve: (() => void) | null = null;

function finishPending() {
  const resolve = pendingResolve;
  pendingResolve = null;
  resolve?.();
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

function cacheKeyFor(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${(h >>> 0).toString(16)}.mp3`;
}

async function ttsFileUri(text: string): Promise<string> {
  const root = cacheDirectory;
  if (!root) throw new Error('cacheDirectory unavailable');
  const dir = `${root}az-tts/`;
  const info = await getInfoAsync(dir);
  if (!info.exists) await makeDirectoryAsync(dir, { intermediates: true });
  const dest = `${dir}${cacheKeyFor(text)}`;
  const existing = await getInfoAsync(dest);
  if (existing.exists && !existing.isDirectory) return dest;

  const res = await apiFetch('/api/tts', {
    method: 'POST',
    body: JSON.stringify({ lang: 'pt', text }),
  });
  if (!res.ok) throw new Error(`tts_${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  await writeAsStringAsync(dest, bytesToBase64(buf), { encoding: 'base64' });
  return dest;
}

export function stopClipAudio(): void {
  playGen += 1;
  finishPending();
  if (!current) return;
  try {
    current.pause();
    current.remove();
  } catch {
    // already released
  }
  current = null;
}

/** Speak a clip line and resolve when playback ends (or is aborted). */
export async function playClipLine(text: string): Promise<void> {
  const trimmed = text.trim();
  if (!trimmed) return;
  const gen = ++playGen;
  finishPending();
  if (current) {
    try {
      current.pause();
      current.remove();
    } catch {
      /* ignore */
    }
    current = null;
  }
  await configureAudioSession('playback');
  const uri = await ttsFileUri(trimmed);
  if (gen !== playGen) return;
  await new Promise<void>((resolve) => {
    if (gen !== playGen) {
      resolve();
      return;
    }
    pendingResolve = resolve;
    const player = createAudioPlayer({ uri }, { downloadFirst: true });
    current = player;
    const sub = player.addListener(
      'playbackStatusUpdate',
      (status: AudioStatus) => {
        if (gen !== playGen) {
          sub.remove();
          if (pendingResolve === resolve) finishPending();
          return;
        }
        if (status.didJustFinish || status.error) {
          sub.remove();
          if (pendingResolve === resolve) finishPending();
        }
      },
    );
    player.play();
  });
}
