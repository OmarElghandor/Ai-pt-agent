import type { ChatLine } from '@/lib/v2/chat/parsePtSpans';
import {
  toTtsSegments,
  ttsCacheKey,
  type TtsSegment,
  type TtsVoiceKind,
} from '@/lib/v2/chat/ttsSegments';
import {
  estimateWordTimingsFromDuration,
  mapAzureBoundariesToDisplayWords,
  type AzureWordBoundary,
  type WordTiming,
} from '@/lib/v2/chat/wordTimings';
import { trimSilenceDetailed } from './silenceTrim';
import {
  recordLineToAudioMs,
  recordSegmentGapMs,
  recordTtsAttempt,
} from './ttsMetrics';

export const TTS_SEGMENT_TIMEOUT_MS = 2500;

export type PlayingSegment = {
  lineIndex: number;
  spanIndex: number;
  kind?: 'pt' | 'eg';
  voiceId?: string;
} | null;

/** Cursor for progressive word/span reveal during TTS playback. */
export type SpokenRevealCursor = {
  lineIndex: number;
  spanIndex: number;
  /** Inclusive last revealed word in the current span (−1 = span not yet showing words). */
  wordThrough: number;
  /** Currently speaking word (highlight). */
  wordCurrent: number;
  /** When true, render full text (flush / timeout / no-audio). */
  showAll: boolean;
} | null;

type SpeakingListener = (speaking: boolean) => void;
type PlayingListener = (seg: PlayingSegment) => void;
type RevealListener = (cursor: SpokenRevealCursor) => void;
type SpeakStartListener = (lineIndex: number) => void;

type SegmentPayload = {
  buffer: AudioBuffer;
  words: WordTiming[];
  leadingTrimMs: number;
};

type CachedEntry = Promise<SegmentPayload | null>;

const bufferCache = new Map<string, CachedEntry>();

let audioCtx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let masterGain: GainNode | null = null;
let speaking = false;
const speakingListeners = new Set<SpeakingListener>();
const playingListeners = new Set<PlayingListener>();
const revealListeners = new Set<RevealListener>();
const speakStartListeners = new Set<SpeakStartListener>();
let playingSegment: PlayingSegment = null;
let spokenReveal: SpokenRevealCursor = null;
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

function notifyReveal(next: SpokenRevealCursor) {
  spokenReveal = next;
  for (const cb of revealListeners) cb(next);
}

function notifySpeakStart(lineIndex: number) {
  for (const cb of speakStartListeners) cb(lineIndex);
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

export function subscribeSpokenReveal(cb: RevealListener): () => void {
  revealListeners.add(cb);
  cb(spokenReveal);
  return () => {
    revealListeners.delete(cb);
  };
}

/** Fires once when a line's first audio segment is about to start. */
export function subscribeSpeakStart(cb: SpeakStartListener): () => void {
  speakStartListeners.add(cb);
  return () => {
    speakStartListeners.delete(cb);
  };
}

export function isChatTtsSpeaking(): boolean {
  return speaking;
}

/** True when master gain is effectively muted. */
export function isChatTtsMuted(): boolean {
  getAudioContext();
  return Boolean(masterGain && masterGain.gain.value < 0.001);
}

export function getChatTtsAnalyser(): AnalyserNode | null {
  getAudioContext();
  return analyser;
}

export function getPlayingSegment(): PlayingSegment {
  return playingSegment;
}

export function getSpokenReveal(): SpokenRevealCursor {
  return spokenReveal;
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
  notifyReveal(null);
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

type FetchResult = {
  blob: Blob;
  azureWords: AzureWordBoundary[];
};

async function fetchSegmentAudio(seg: TtsSegment): Promise<FetchResult | null> {
  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        seg.kind === 'eg'
          ? { text: seg.text, lang: 'ar', speaker: seg.voiceId, timings: true }
          : { text: seg.text, lang: 'pt', voice: seg.voiceId, timings: true },
      ),
    });
    if (!res.ok) return null;

    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      const json = (await res.json()) as {
        audio?: string;
        contentType?: string;
        words?: AzureWordBoundary[];
      };
      if (!json.audio) return null;
      const bin = Uint8Array.from(atob(json.audio), (c) => c.charCodeAt(0));
      const blob = new Blob([bin], {
        type: json.contentType || 'audio/mpeg',
      });
      return { blob, azureWords: json.words ?? [] };
    }

    return { blob: await res.blob(), azureWords: [] };
  } catch {
    return null;
  }
}

async function decodePayload(
  ctx: BaseAudioContext,
  fetched: FetchResult,
  seg: TtsSegment,
): Promise<SegmentPayload | null> {
  try {
    const ab = await fetched.blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(ab.slice(0));
    const { buffer, leadingTrimMs } = trimSilenceDetailed(ctx, decoded);
    const durationMs = buffer.duration * 1000;

    const displayText = seg.displayText || seg.text;
    const words =
      seg.kind === 'pt'
        ? mapAzureBoundariesToDisplayWords(
            displayText,
            fetched.azureWords,
            durationMs,
            leadingTrimMs,
          )
        : estimateWordTimingsFromDuration(displayText, durationMs);

    return { buffer, words, leadingTrimMs };
  } catch {
    return null;
  }
}

/** Prefetch + decode one TTS segment; cached by (voice, text). */
export function prefetchSegment(seg: TtsSegment): Promise<AudioBuffer | null> {
  return prefetchSegmentPayload(seg).then((p) => p?.buffer ?? null);
}

function prefetchSegmentPayload(seg: TtsSegment): CachedEntry {
  const key = ttsCacheKey(seg.voiceId, seg.text);
  const cached = bufferCache.get(key);
  if (cached) return cached;

  const promise = (async (): Promise<SegmentPayload | null> => {
    const ctx = await ensureResumed();
    if (!ctx) {
      recordTtsAttempt(seg.kind, false);
      return null;
    }
    const fetched = await fetchSegmentAudio(seg);
    if (!fetched) {
      recordTtsAttempt(seg.kind, false);
      bufferCache.delete(key);
      return null;
    }
    const payload = await decodePayload(ctx, fetched, seg);
    recordTtsAttempt(seg.kind, Boolean(payload));
    if (!payload) bufferCache.delete(key);
    return payload;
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
  payloads: (SegmentPayload | null)[];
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
      payloads: [],
      waitMs: 0,
    };
  }

  const promises = segments.map((s) => prefetchSegmentPayload(s));
  const first = promises[0]!;

  const raced = await Promise.race([
    first.then((payload) => ({ kind: 'ok' as const, payload })),
    new Promise<{ kind: 'timeout' }>((resolve) =>
      setTimeout(() => resolve({ kind: 'timeout' }), timeoutMs),
    ),
  ]);

  const waitMs = performance.now() - started;
  const firstPayload = raced.kind === 'ok' ? raced.payload : null;
  const payloads: (SegmentPayload | null)[] = segments.map((_, i) =>
    i === 0 ? firstPayload : null,
  );
  const buffers: (AudioBuffer | null)[] = payloads.map((p) => p?.buffer ?? null);

  if (!firstPayload) {
    return {
      playable: true,
      skipAudio: true,
      segments,
      buffers,
      payloads,
      waitMs,
    };
  }

  return {
    playable: true,
    skipAudio: false,
    segments,
    buffers,
    payloads,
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
    /** Called when the first playable segment is scheduled to start. */
    onSpeakStart?: (lineIndex: number) => void;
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
    notifyReveal({
      lineIndex: opts.lineIndex,
      spanIndex: Number.MAX_SAFE_INTEGER,
      wordThrough: Number.MAX_SAFE_INTEGER,
      wordCurrent: -1,
      showAll: true,
    });
    return;
  }

  const ctx = await ensureResumed();
  if (!ctx || gen !== playGeneration) return;

  // Ensure all buffers we need; fetch any still null without blocking forever
  const payloads: (SegmentPayload | null)[] = [...ready.payloads];
  await Promise.all(
    ready.segments.map(async (seg, i) => {
      if (payloads[i]) return;
      payloads[i] = await Promise.race([
        prefetchSegmentPayload(seg),
        new Promise<null>((r) =>
          setTimeout(() => r(null), TTS_SEGMENT_TIMEOUT_MS),
        ),
      ]);
    }),
  );

  if (gen !== playGeneration) return;

  const playable = ready.segments
    .map((seg, i) => ({ seg, payload: payloads[i]! }))
    .filter((x) => x.payload);

  if (playable.length === 0) {
    notifyReveal({
      lineIndex: opts.lineIndex,
      spanIndex: Number.MAX_SAFE_INTEGER,
      wordThrough: Number.MAX_SAFE_INTEGER,
      wordCurrent: -1,
      showAll: true,
    });
    return;
  }

  const muted = isChatTtsMuted();
  if (muted) {
    // Timed full-line reveal without audible TTS — caller still reveals the line.
    notifyReveal({
      lineIndex: opts.lineIndex,
      spanIndex: Number.MAX_SAFE_INTEGER,
      wordThrough: Number.MAX_SAFE_INTEGER,
      wordCurrent: -1,
      showAll: true,
    });
    opts.onSpeakStart?.(opts.lineIndex);
    notifySpeakStart(opts.lineIndex);
    return;
  }

  notifySpeaking(true);
  let when = ctx.currentTime + 0.02;
  let prevEnd = when;
  const localTimers: ReturnType<typeof setTimeout>[] = [];
  const ends: Promise<void>[] = [];
  let spokeStart = false;

  for (let i = 0; i < playable.length; i++) {
    if (gen !== playGeneration) break;
    const { seg, payload } = playable[i]!;
    const buf = payload.buffer;
    if (i > 0) {
      const gapMs = Math.max(0, (when - prevEnd) * 1000);
      recordSegmentGapMs(gapMs);
    }
    const startAt = when;
    const delayMs = Math.max(0, (startAt - ctx.currentTime) * 1000);
    const spanIndex = seg.spanIndex;
    const timer = setTimeout(() => {
      highlightTimers.delete(timer);
      if (gen !== playGeneration) return;
      notifyPlaying({
        lineIndex: opts.lineIndex,
        spanIndex,
        kind: seg.kind,
        voiceId: seg.voiceId,
      });
      if (!spokeStart) {
        spokeStart = true;
        opts.onSpeakStart?.(opts.lineIndex);
        notifySpeakStart(opts.lineIndex);
      }
      // Reveal first word immediately when span starts (word timers handle the rest).
      if (payload.words.length > 0) {
        notifyReveal({
          lineIndex: opts.lineIndex,
          spanIndex,
          wordThrough: 0,
          wordCurrent: 0,
          showAll: false,
        });
      } else {
        notifyReveal({
          lineIndex: opts.lineIndex,
          spanIndex,
          wordThrough: Number.MAX_SAFE_INTEGER,
          wordCurrent: -1,
          showAll: false,
        });
      }
    }, delayMs);
    localTimers.push(timer);
    highlightTimers.add(timer);

    // Schedule words 1..n (word 0 already handled at span start).
    for (let wi = 1; wi < payload.words.length; wi++) {
      const w = payload.words[wi]!;
      const wordDelayMs = Math.max(
        0,
        (startAt + w.offsetMs / 1000 - ctx.currentTime) * 1000,
      );
      const wordIndex = wi;
      const wTimer = setTimeout(() => {
        highlightTimers.delete(wTimer);
        if (gen !== playGeneration) return;
        notifyReveal({
          lineIndex: opts.lineIndex,
          spanIndex,
          wordThrough: wordIndex,
          wordCurrent: wordIndex,
          showAll: false,
        });
      }, wordDelayMs);
      localTimers.push(wTimer);
      highlightTimers.add(wTimer);
    }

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
    // Keep last reveal so completed line stays fully visible.
    notifyReveal({
      lineIndex: opts.lineIndex,
      spanIndex: Number.MAX_SAFE_INTEGER,
      wordThrough: Number.MAX_SAFE_INTEGER,
      wordCurrent: -1,
      showAll: false,
    });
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
