/**
 * Playback queue policy (20 §2.5 / web streamAudioPipeline):
 * - Prefetch all segment URLs in parallel.
 * - Play in order.
 * - Never let a later helper-language fetch block the current/target segment:
 *   wait only for the head segment; start later fetches but don't await them
 *   before starting playback of a ready head.
 */

export type AudioSegmentKind = 'target' | 'helper' | 'ui';

export type AudioQueueItem = {
  id: string;
  /** Absolute HTTPS URL (or local file URI once cached). */
  url: string;
  kind: AudioSegmentKind;
  lang?: string;
};

export type PrefetchStatus = 'pending' | 'ready' | 'failed';

export type PrefetchEntry = {
  item: AudioQueueItem;
  status: PrefetchStatus;
  /** Local URI or original URL when ready. */
  playUri?: string;
  error?: string;
};

export type AudioQueueState = {
  items: AudioQueueItem[];
  /** Index of the segment currently playing / next to play. */
  cursor: number;
  prefetches: Map<string, PrefetchEntry>;
  playing: boolean;
  /** True after stop() or natural end. */
  done: boolean;
};

export function createAudioQueue(items: AudioQueueItem[]): AudioQueueState {
  const prefetches = new Map<string, PrefetchEntry>();
  for (const item of items) {
    prefetches.set(item.id, { item, status: 'pending' });
  }
  return {
    items,
    cursor: 0,
    prefetches,
    playing: false,
    done: items.length === 0,
  };
}

/** Mark a prefetch result without advancing the cursor. */
export function markPrefetch(
  state: AudioQueueState,
  id: string,
  result:
    | { ok: true; playUri: string }
    | { ok: false; error?: string },
): AudioQueueState {
  const prev = state.prefetches.get(id);
  if (!prev) return state;
  const next = new Map(state.prefetches);
  next.set(id, {
    ...prev,
    status: result.ok ? 'ready' : 'failed',
    playUri: result.ok ? result.playUri : undefined,
    error: result.ok ? undefined : result.error,
  });
  return { ...state, prefetches: next };
}

/**
 * Whether we may start playing the head segment now.
 * Ready → yes. Failed → skip (caller advances). Pending → no (wait).
 */
export function headPlayDecision(
  state: AudioQueueState,
):
  | { action: 'wait' }
  | { action: 'play'; playUri: string; item: AudioQueueItem }
  | { action: 'skip'; item: AudioQueueItem }
  | { action: 'done' } {
  if (state.done || state.cursor >= state.items.length) {
    return { action: 'done' };
  }
  const item = state.items[state.cursor]!;
  const entry = state.prefetches.get(item.id);
  if (!entry || entry.status === 'pending') return { action: 'wait' };
  if (entry.status === 'failed' || !entry.playUri) {
    return { action: 'skip', item };
  }
  return { action: 'play', playUri: entry.playUri, item };
}

export function advanceQueue(state: AudioQueueState): AudioQueueState {
  const cursor = state.cursor + 1;
  if (cursor >= state.items.length) {
    return { ...state, cursor, playing: false, done: true };
  }
  return { ...state, cursor, playing: false };
}

export function setPlaying(
  state: AudioQueueState,
  playing: boolean,
): AudioQueueState {
  return { ...state, playing };
}

export function stopQueue(state: AudioQueueState): AudioQueueState {
  return { ...state, playing: false, done: true };
}

/**
 * Order segments so target-language clips come before helper for the same
 * logical beat when callers pass mixed lists. Stable sort by kind priority.
 */
export function orderSegmentsForPlayback(
  items: AudioQueueItem[],
): AudioQueueItem[] {
  const rank = (k: AudioSegmentKind) =>
    k === 'target' ? 0 : k === 'helper' ? 1 : 2;
  return [...items]
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const dr = rank(a.item.kind) - rank(b.item.kind);
      if (dr !== 0) return dr;
      return a.index - b.index;
    })
    .map((x) => x.item);
}

/** IDs that should be fetched immediately (all of them — parallel). */
export function prefetchIds(state: AudioQueueState): string[] {
  return state.items.map((i) => i.id);
}

/**
 * True when a helper segment's pending fetch must not delay the head target.
 * Callers should start helper fetches but only `await` the head.
 */
export function shouldNotBlockOn(
  state: AudioQueueState,
  id: string,
): boolean {
  const head = state.items[state.cursor];
  if (!head) return true;
  if (id === head.id) return false;
  const entry = state.prefetches.get(id);
  return entry?.item.kind === 'helper' || entry?.item.kind === 'ui';
}
