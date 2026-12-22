/** Pure loudness → mouth mapping for the Nour avatar (no React, no audio graph). */

export const MOUTH_NOISE_FLOOR = 0.018;
export const MOUTH_GAIN = 5.4;
export const MOUTH_ATTACK = 0.55;
export const MOUTH_RELEASE = 0.18;
export const MOUTH_CLOSE_MS = 150;

export function rmsFromTimeDomain(data: Uint8Array): number {
  if (data.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    const v = (data[i]! - 128) / 128;
    sum += v * v;
  }
  return Math.sqrt(sum / data.length);
}

/** Map RMS to 0–100. Silence stays 0; normal speech lands roughly 40–90. */
export function mouthFromRms(rms: number): number {
  if (rms <= MOUTH_NOISE_FLOOR) return 0;
  const scaled = (rms - MOUTH_NOISE_FLOOR) * MOUTH_GAIN * 100;
  return Math.max(0, Math.min(100, scaled));
}

/** Fast attack, slower release so the mouth does not flicker. */
export function smoothMouth(current: number, target: number): number {
  const coeff = target > current ? MOUTH_ATTACK : MOUTH_RELEASE;
  return current + (target - current) * coeff;
}

/** Ease toward 0 over ~150 ms given elapsed frame time. */
export function easeMouthClosed(
  current: number,
  dtMs: number,
  durationMs: number = MOUTH_CLOSE_MS,
): number {
  if (current <= 0 || dtMs <= 0) return Math.max(0, current);
  const next = current - 100 * (dtMs / durationMs);
  return next < 0.4 ? 0 : next;
}

/** Gentle fake open/close when an analyser cannot read the clip. */
export function fakeMouthAt(elapsedMs: number): number {
  const wave = 0.5 + 0.5 * Math.sin(elapsedMs / 90);
  return 38 + wave * 42;
}

export function isNourVoiceId(voiceId: string | undefined | null): boolean {
  if (!voiceId) return false;
  return voiceId === 'pt-PT-RaquelNeural' || voiceId === 'Sarah';
}

export type PipelineLipSyncMode = 'all' | 'nour-eg';

export type PipelineMouthPlaying = {
  lineIndex: number;
  kind?: 'pt' | 'eg';
} | null;

export type PipelineMouthReveal = {
  lineIndex: number;
  showAll: boolean;
} | null;

/**
 * Mouth follows loudness only while captions are revealing the same spoken line.
 * `showAll` means flush / mute / skip-audio — keep the mouth closed.
 */
export function pipelineMouthShouldTalk(opts: {
  speaking: boolean;
  playing: PipelineMouthPlaying;
  reveal: PipelineMouthReveal;
  lipSync: PipelineLipSyncMode;
}): boolean {
  const { speaking, playing, reveal, lipSync } = opts;
  if (!speaking || !playing || !reveal) return false;
  if (reveal.showAll) return false;
  if (reveal.lineIndex !== playing.lineIndex) return false;
  if (lipSync === 'nour-eg' && playing.kind !== 'eg') return false;
  return true;
}
