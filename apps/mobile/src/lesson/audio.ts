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
import { playTalkTts, stopTalkTts } from '../talk/tts';
import { playCardTts, stopCardAudio } from '../cards/tts';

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

function stopLocal(): void {
  if (!current) return;
  try {
    current.pause();
    current.remove();
  } catch {
    // already released
  }
  current = null;
}

export function stopLessonAudio(): void {
  playGen += 1;
  stopLocal();
  stopTalkTts();
  stopCardAudio();
}

function playUri(uri: string, gen: number, rate = 1): Promise<void> {
  return new Promise((resolve) => {
    if (gen !== playGen) {
      resolve();
      return;
    }
    stopLocal();
    const player = createAudioPlayer({ uri }, { downloadFirst: true });
    current = player;
    if (rate !== 1) {
      try {
        player.setPlaybackRate(rate);
      } catch {
        // optional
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

/** Prefer a recorded URL, else helper/target TTS. */
export async function playLessonLine(opts: {
  text: string;
  lang?: 'pt' | 'ar';
  audioUrl?: string | null;
  rate?: number;
}): Promise<void> {
  const gen = ++playGen;
  stopTalkTts();
  stopCardAudio();
  const url = opts.audioUrl?.trim();
  if (url) {
    try {
      await configureAudioSession('playback');
      if (gen !== playGen) return;
      await playUri(url, gen, opts.rate ?? 1);
      return;
    } catch {
      // fall through to TTS
    }
  }
  if (gen !== playGen) return;
  if ((opts.lang ?? 'pt') === 'ar') {
    await playTalkTts({ text: opts.text, lang: 'ar', rate: opts.rate });
  } else {
    await playCardTts({ text: opts.text, rate: opts.rate });
  }
}

export async function playStoryLineAudio(opts: {
  storyId?: string;
  lineIndex: number;
  speaker: string;
  text: string;
  version?: number;
  speed?: 'normal' | 'slow';
  recordedUrl?: string | null;
}): Promise<void> {
  const gen = ++playGen;
  stopTalkTts();
  stopCardAudio();
  if (opts.recordedUrl?.trim()) {
    try {
      await configureAudioSession('playback');
      if (gen !== playGen) return;
      await playUri(opts.recordedUrl.trim(), gen, opts.speed === 'slow' ? 0.7 : 1);
      return;
    } catch {
      // fall through
    }
  }
  if (opts.storyId) {
    try {
      const res = await apiFetch(
        `/api/v2/stories/${encodeURIComponent(opts.storyId)}/lines/${opts.lineIndex}/tts`,
        {
          method: 'POST',
          body: JSON.stringify({
            speed: opts.speed ?? 'normal',
            speaker: opts.speaker,
            ...(typeof opts.version === 'number' ? { version: opts.version } : {}),
          }),
        },
      );
      if (res.ok) {
        const root = cacheDirectory;
        if (root) {
          const dir = `${root}az-lesson/`;
          const info = await getInfoAsync(dir);
          if (!info.exists) await makeDirectoryAsync(dir, { intermediates: true });
          const dest = `${dir}story_${opts.storyId}_${opts.lineIndex}_${opts.speed ?? 'normal'}.mp3`;
          const buf = new Uint8Array(await res.arrayBuffer());
          await writeAsStringAsync(dest, bytesToBase64(buf), {
            encoding: 'base64',
          });
          if (gen !== playGen) return;
          await configureAudioSession('playback');
          await playUri(dest, gen, 1);
          return;
        }
      }
    } catch {
      // fall through to TTS
    }
  }
  if (gen !== playGen) return;
  await playCardTts({
    text: opts.text,
    rate: opts.speed === 'slow' ? 0.7 : 1,
  });
}
