import type { ChatLine } from '@/lib/v2/chat/parsePtSpans';
import {
  toTtsSegments,
  ttsCacheKey,
  type TtsSegment,
  type TtsVoiceKind,
} from '@/lib/v2/chat/ttsSegments';
import { trimSilenceWithContext } from './silenceTrim';
import {
  recordLineToAudioMs,
  recordSegmentGapMs,
  recordTtsAttempt,
} from './ttsMetrics';

export const TTS_SEGMENT_TIMEOUT_MS = 2500;

export type PlayingSegment = {
  lineIndex: number;
  spanIndex: number;
} | null;

type SpeakingListener = (speaking: boolean) => void;
type PlayingListener = (seg: PlayingSegment) => void;

type CachedEntry = Promise<AudioBuffer | null>;

const bufferCache = new Map<string, CachedEntry>();

let audioCtx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let masterGain: GainNode | null = null;
let speaking = false;
const speakingListeners = new Set<SpeakingListener>();
const playingListeners = new Set<PlayingListener>();
let playingSegment: PlayingSegment = null;
let playGeneration = 0;
const activeSources = new Set<AudioBufferSourceNode>();
const highlightTimers = new Set<ReturnType<typeof setTimeout>>();

function notifySpeaking(next: boolean) {
  if (speaking === next) return;
  speaking = next;
  for (const cb of speakingListeners) cb(next);
}

function notifyPlaying(next: PlayingSegment) {
  playingSegment = next;
  for (const cb of playingListeners) cb(next);
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.7;
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 1;
    masterGain.connect(analyser);
    analyser.connect(audioCtx.destination);
  }
  return audioCtx;
}

export function subscribeChatTtsSpeaking(cb: SpeakingListener): () => void {
  speakingListeners.add(cb);
  cb(speaking);
  return () => {
    speakingListeners.delete(cb);
  };
}

export function subscribePlayingSegment(cb: PlayingListener): () => void {
  playingListeners.add(cb);
  cb(playingSegment);
  return () => {
    playingListeners.delete(cb);
  };
}

export function isChatTtsSpeaking(): boolean {
  return speaking;
}

export function getChatTtsAnalyser(): AnalyserNode | null {
  getAudioContext();
  return analyser;
}

export function getPlayingSegment(): PlayingSegment {
  return playingSegment;
}

export function stopChatTts(): void {
  playGeneration += 1;
  for (const src of activeSources) {
    try {
      src.stop();
    } catch {
      /* already stopped */
    }
  }
  activeSources.clear();
  for (const t of highlightTimers) clearTimeout(t);
  highlightTimers.clear();
  notifySpeaking(false);
  notifyPlaying(null);
}

async function ensureResumed(): Promise<AudioContext | null> {
  const ctx = getAudioContext();
  if (!ctx) return null;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      /* ignore */
    }
  }
  return ctx;
}

async function fetchSegmentBlob(seg: TtsSegment): Promise<Blob | null> {
  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        seg.kind === 'eg'
          ? { text: seg.text, lang: 'ar', speaker: seg.voiceId }
          : { text: seg.text, lang: 'pt', voice: seg.voiceId },
      ),
    });
    if (!res.ok) return null;
    return await res.blob();
  } catch {
    return null;
  }
}

async function decodeBlob(
  ctx: BaseAudioContext,
  blob: Blob,
): Promise<AudioBuffer | null> {
  try {
    const ab = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(ab.slice(0));
    return trimSilenceWithContext(ctx, decoded);
  } catch {
    return null;
  }
}

/** Prefetch + decode one TTS segment; cached by (voice, text). */
export function prefetchSegment(seg: TtsSegment): CachedEntry {
  const key = ttsCacheKey(seg.voiceId, seg.text);
  const cached = bufferCache.get(key);
  if (cached) return cached;

  const promise = (async (): Promise<AudioBuffer | null> => {
    const ctx = await ensureResumed();
    if (!ctx) {
      recordTtsAttempt(seg.kind, false);
      return null;
    }
    const blob = await fetchSegmentBlob(seg);
    if (!blob) {
      recordTtsAttempt(seg.kind, false);
      bufferCache.delete(key);
      return null;
    }
    const buf = await decodeBlob(ctx, blob);
    recordTtsAttempt(seg.kind, Boolean(buf));
    if (!buf) bufferCache.delete(key);
    return buf;
  })();

  bufferCache.set(key, promise);
  return promise;
}

/** Kick off TTS for every segment of a line in parallel. */
export function prefetchLine(line: ChatLine): Promise<(AudioBuffer | null)[]> {
  const segs = toTtsSegments(line);
  if (segs.length === 0) return Promise.resolve([]);
  return Promise.all(segs.map((s) => prefetchSegment(s)));
}

export type LineAudioReady = {
  /** True when at least the first segment has a buffer (or line has no audio). */
  playable: boolean;
  /** Skip audio for this line (timeout / all failed / empty). */
  skipAudio: boolean;
  segments: TtsSegment[];
  buffers: (AudioBuffer | null)[];
  /** ms from call start until first buffer (or timeout). */
  waitMs: number;
};

/**
 * Wait until the first segment buffer is ready, or timeout / failure.
 * All segments are requested in parallel when this is called (if not already).
 */
export async function waitLinePlayable(
  line: ChatLine,
  timeoutMs: number = TTS_SEGMENT_TIMEOUT_MS,
): Promise<LineAudioReady> {
  const started = performance.now();
  const segments = toTtsSegments(line);
  if (segments.length === 0) {
    return {
      playable: true,
      skipAudio: true,
      segments,
      buffers: [],
      waitMs: 0,
    };
  }

  const promises = segments.map((s) => prefetchSegment(s));
  const first = promises[0]!;

  const raced = await Promise.race([
    first.then((buf) => ({ kind: 'ok' as const, buf })),
    new Promise<{ kind: 'timeout' }>((resolve) =>
      setTimeout(() => resolve({ kind: 'timeout' }), timeoutMs),
    ),
  ]);

  const waitMs = performance.now() - started;
  const firstBuf = raced.kind === 'ok' ? raced.buf : null;
  // Later segments keep fetching in the background; playLineScheduled awaits them.
  const buffers: (AudioBuffer | null)[] = segments.map((_, i) =>
    i === 0 ? firstBuf : null,
  );

  if (!firstBuf) {
    return {
      playable: true,
      skipAudio: true,
      segments,
      buffers,
      waitMs,
    };
  }

  return {
    playable: true,
    skipAudio: false,
    segments,
    buffers,
    waitMs,
  };
}

function scheduleBuffer(
  ctx: AudioContext,
  buffer: AudioBuffer,
  when: number,
): { source: AudioBufferSourceNode; end: number } {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  if (masterGain) source.connect(masterGain);
  else source.connect(ctx.destination);
  source.start(when);
  activeSources.add(source);
  source.onended = () => {
    activeSources.delete(source);
  };
  return { source, end: when + buffer.duration };
}

/**
 * Gaplessly play a line's segments via Web Audio scheduling.
 * Resolves when the last segment ends (or immediately if skip).
 */
export async function playLineScheduled(
  line: ChatLine,
  opts: {
    lineIndex: number;
    /** Wall-clock when the line finished parsing (for metrics). */
    lineCompleteAt?: number;
    skipAudio?: boolean;
    ready?: LineAudioReady;
  },
): Promise<void> {
  const gen = playGeneration;
  const ready =
    opts.ready ??
    (await waitLinePlayable(line, TTS_SEGMENT_TIMEOUT_MS));

  if (gen !== playGeneration) return;

  if (opts.lineCompleteAt != null && !opts.skipAudio && !ready.skipAudio) {
    recordLineToAudioMs(performance.now() - opts.lineCompleteAt);
  }

  if (opts.skipAudio || ready.skipAudio) {
    return;
  }

  const ctx = await ensureResumed();
  if (!ctx || gen !== playGeneration) return;

  // Ensure all buffers we need; fetch any still null without blocking forever
  const buffers: (AudioBuffer | null)[] = [...ready.buffers];
  await Promise.all(
    ready.segments.map(async (seg, i) => {
      if (buffers[i]) return;
      buffers[i] = await Promise.race([
        prefetchSegment(seg),
        new Promise<null>((r) =>
          setTimeout(() => r(null), TTS_SEGMENT_TIMEOUT_MS),
        ),
      ]);
    }),
  );

  if (gen !== playGeneration) return;

  const playable = ready.segments
    .map((seg, i) => ({ seg, buf: buffers[i]! }))
    .filter((x) => x.buf);

  if (playable.length === 0) return;

  notifySpeaking(true);
  let when = ctx.currentTime + 0.02;
  let prevEnd = when;
  const localTimers: ReturnType<typeof setTimeout>[] = [];

  const ends: Promise<void>[] = [];

  for (let i = 0; i < playable.length; i++) {
    if (gen !== playGeneration) break;
    const { seg, buf } = playable[i]!;
    if (i > 0) {
      const gapMs = Math.max(0, (when - prevEnd) * 1000);
      recordSegmentGapMs(gapMs);
    }
    const startAt = when;
    const delayMs = Math.max(0, (startAt - ctx.currentTime) * 1000);
    const timer = setTimeout(() => {
      highlightTimers.delete(timer);
      if (gen !== playGeneration) return;
      notifyPlaying({
        lineIndex: opts.lineIndex,
        spanIndex: seg.spanIndex,
      });
    }, delayMs);
    localTimers.push(timer);
    highlightTimers.add(timer);
    const { source, end } = scheduleBuffer(ctx, buf, startAt);
    prevEnd = end;
    when = end;
    ends.push(
      new Promise<void>((resolve) => {
        source.addEventListener('ended', () => resolve(), { once: true });
      }),
    );
  }

  try {
    await Promise.all(ends);
  } finally {
    for (const t of localTimers) {
      clearTimeout(t);
      highlightTimers.delete(t);
    }
  }

  if (gen === playGeneration) {
    notifySpeaking(false);
    notifyPlaying(null);
  }
}

/** Play one text clip (manual buttons / hints). */
export async function playChatTts(
  text: string,
  lang: 'eg' | 'tl',
): Promise<void> {
  const kind: TtsVoiceKind = lang === 'eg' ? 'eg' : 'pt';
  const line: ChatLine = {
    kind: kind === 'pt' ? 'pt' : 'eg',
    spans: [{ kind, text }],
    text,
  };
  stopChatTts();
  await playLineScheduled(line, { lineIndex: -1 });
}

/** Play every span of a line (manual replay). */
export async function playChatLineAudio(line: ChatLine): Promise<void> {
  stopChatTts();
  await playLineScheduled(line, { lineIndex: -1 });
}

export function playStageSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    void ctx.resume();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = 880;
    g.gain.value = 0.04;
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
    o.stop(ctx.currentTime + 0.2);
  } catch {
    /* ignore */
  }
}
