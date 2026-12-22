/**
 * Optional HTMLAudio tap for Nour Egyptian notes (practice chat mode).
 * Used only when NEXT_PUBLIC_NOUR_AVATAR is on. Fetch/queue stay unchanged.
 */

import { isNourAvatarEnabled } from './nourAvatarFlag';

export type NourClipSource =
  | { kind: 'analyser'; analyser: AnalyserNode }
  | { kind: 'fake'; startedAt: number }
  | null;

type ClipListener = (source: NourClipSource) => void;

let clipCtx: AudioContext | null = null;
let clipSource: NourClipSource = null;
const clipListeners = new Set<ClipListener>();
const tapped = new WeakMap<HTMLAudioElement, MediaElementAudioSourceNode>();

function notifyClip(next: NourClipSource) {
  clipSource = next;
  for (const cb of clipListeners) cb(next);
}

function getClipContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!clipCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return null;
    clipCtx = new Ctx();
  }
  return clipCtx;
}

export function subscribeNourClip(cb: ClipListener): () => void {
  clipListeners.add(cb);
  cb(clipSource);
  return () => {
    clipListeners.delete(cb);
  };
}

export function getNourClipSource(): NourClipSource {
  return clipSource;
}

/**
 * Route a blob-URL Audio element through an analyser when possible.
 * Returns a cleanup that stops reporting to the avatar.
 */
export function attachNourClipAnalyser(audio: HTMLAudioElement): () => void {
  if (!isNourAvatarEnabled()) return () => undefined;

  let ctx: AudioContext | null = null;
  let source: MediaElementAudioSourceNode | undefined;
  let analyser: AnalyserNode | null = null;
  let armed = false;

  const arm = () => {
    if (armed) return;
    armed = true;
    if (analyser) notifyClip({ kind: 'analyser', analyser });
    else notifyClip({ kind: 'fake', startedAt: performance.now() });
  };

  const onPlaying = () => arm();

  const stop = () => {
    audio.removeEventListener('playing', onPlaying);
    notifyClip(null);
  };

  try {
    ctx = getClipContext();
    if (!ctx) {
      if (!audio.paused && !audio.ended) arm();
      else audio.addEventListener('playing', onPlaying);
      return stop;
    }
    void ctx.resume().catch(() => undefined);

    source = tapped.get(audio);
    if (!source) {
      source = ctx.createMediaElementSource(audio);
      tapped.set(audio, source);
    }
    analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.3;
    source.connect(ctx.destination);
    source.connect(analyser);
    if (!audio.paused && !audio.ended) arm();
    else audio.addEventListener('playing', onPlaying);
    return () => {
      try {
        analyser?.disconnect();
      } catch {
        /* already disconnected */
      }
      stop();
    };
  } catch {
    if (source && ctx) {
      try {
        source.connect(ctx.destination);
      } catch {
        /* already connected */
      }
    }
    analyser = null;
    if (!audio.paused && !audio.ended) arm();
    else audio.addEventListener('playing', onPlaying);
    return stop;
  }
}
