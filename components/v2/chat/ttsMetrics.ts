export type ChatTtsVoiceKind = 'pt' | 'eg';

export type ChatTtsMetricsSnapshot = {
  /** line-complete → audio-start latencies (ms). */
  lineToAudioMs: number[];
  /** Gap between consecutive scheduled segments (ms). */
  segmentGapsMs: number[];
  failures: { pt: number; eg: number };
  attempts: { pt: number; eg: number };
};

type Listener = (snap: ChatTtsMetricsSnapshot) => void;

const state: ChatTtsMetricsSnapshot = {
  lineToAudioMs: [],
  segmentGapsMs: [],
  failures: { pt: 0, eg: 0 },
  attempts: { pt: 0, eg: 0 },
};

const listeners = new Set<Listener>();

function notify() {
  const snap = getChatTtsMetrics();
  for (const cb of listeners) cb(snap);
}

export function getChatTtsMetrics(): ChatTtsMetricsSnapshot {
  return {
    lineToAudioMs: [...state.lineToAudioMs],
    segmentGapsMs: [...state.segmentGapsMs],
    failures: { ...state.failures },
    attempts: { ...state.attempts },
  };
}

export function resetChatTtsMetrics(): void {
  state.lineToAudioMs = [];
  state.segmentGapsMs = [];
  state.failures = { pt: 0, eg: 0 };
  state.attempts = { pt: 0, eg: 0 };
  notify();
}

export function recordLineToAudioMs(ms: number): void {
  if (!Number.isFinite(ms) || ms < 0) return;
  state.lineToAudioMs.push(ms);
  if (state.lineToAudioMs.length > 200) state.lineToAudioMs.shift();
  notify();
}

export function recordSegmentGapMs(ms: number): void {
  if (!Number.isFinite(ms) || ms < 0) return;
  state.segmentGapsMs.push(ms);
  if (state.segmentGapsMs.length > 200) state.segmentGapsMs.shift();
  notify();
}

export function recordTtsAttempt(
  voice: ChatTtsVoiceKind,
  ok: boolean,
): void {
  state.attempts[voice] += 1;
  if (!ok) state.failures[voice] += 1;
  notify();
}

export function subscribeChatTtsMetrics(cb: Listener): () => void {
  listeners.add(cb);
  cb(getChatTtsMetrics());
  return () => {
    listeners.delete(cb);
  };
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[idx]!;
}

export function summarizeChatTtsMetrics(snap: ChatTtsMetricsSnapshot): {
  lineToAudioP50: number | null;
  lineToAudioP95: number | null;
  segmentGapP50: number | null;
  segmentGapP95: number | null;
  failRatePt: number | null;
  failRateEg: number | null;
} {
  const lineSorted = [...snap.lineToAudioMs].sort((a, b) => a - b);
  const gapSorted = [...snap.segmentGapsMs].sort((a, b) => a - b);
  return {
    lineToAudioP50: percentile(lineSorted, 50),
    lineToAudioP95: percentile(lineSorted, 95),
    segmentGapP50: percentile(gapSorted, 50),
    segmentGapP95: percentile(gapSorted, 95),
    failRatePt:
      snap.attempts.pt > 0
        ? snap.failures.pt / snap.attempts.pt
        : null,
    failRateEg:
      snap.attempts.eg > 0
        ? snap.failures.eg / snap.attempts.eg
        : null,
  };
}
