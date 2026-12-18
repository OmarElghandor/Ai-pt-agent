import {
  createAudioPlayer,
  type AudioPlayer,
  type AudioStatus,
} from 'expo-audio';
import {
  advanceQueue,
  createAudioQueue,
  headPlayDecision,
  markPrefetch,
  orderSegmentsForPlayback,
  setPlaying,
  stopQueue,
  type AudioQueueItem,
  type AudioQueueState,
} from '@a-z-talkie/shared/audio';
import { prefetchAudioUrls } from './cache';
import { configureAudioSession, onAudioInterrupt } from './session';

export type PlaybackQueueEvents = {
  onSegmentStart?: (item: AudioQueueItem) => void;
  onSegmentEnd?: (item: AudioQueueItem) => void;
  onDone?: () => void;
  onError?: (err: Error, item?: AudioQueueItem) => void;
  onInterrupted?: (reason: string) => void;
};

/**
 * Plays a mixed target/helper queue in order.
 * Prefetches all segments in parallel; never waits on a later helper
 * before starting a ready head (shared queue policy).
 */
export class PlaybackQueue {
  private state: AudioQueueState;
  private player: AudioPlayer | null = null;
  private statusSub: { remove: () => void } | null = null;
  private interruptUnsub: (() => void) | null = null;
  private events: PlaybackQueueEvents;
  private runId = 0;
  private waitingForHead = false;

  constructor(items: AudioQueueItem[], events: PlaybackQueueEvents = {}) {
    this.state = createAudioQueue(orderSegmentsForPlayback(items));
    this.events = events;
  }

  get queueState(): AudioQueueState {
    return this.state;
  }

  async start(): Promise<void> {
    const myRun = ++this.runId;
    await configureAudioSession('playback');
    this.interruptUnsub?.();
    this.interruptUnsub = onAudioInterrupt((reason) => {
      this.pause();
      this.events.onInterrupted?.(reason);
    });

    // Kick every fetch in parallel — do not await helpers before head.
    const entries = this.state.items.map((i) => ({ id: i.id, url: i.url }));
    void this.prefetchAll(entries, myRun);

    await this.pump(myRun);
  }

  pause(): void {
    this.player?.pause();
    this.state = setPlaying(this.state, false);
  }

  resume(): void {
    if (this.state.done) return;
    this.player?.play();
    this.state = setPlaying(this.state, true);
  }

  stop(): void {
    this.runId += 1;
    this.teardownPlayer();
    this.state = stopQueue(this.state);
    this.interruptUnsub?.();
    this.interruptUnsub = null;
  }

  private async prefetchAll(
    entries: { id: string; url: string }[],
    myRun: number,
  ): Promise<void> {
    const results = await prefetchAudioUrls(entries);
    if (myRun !== this.runId) return;
    for (const [id, result] of results) {
      this.state = markPrefetch(this.state, id, result);
    }
    if (this.waitingForHead) {
      this.waitingForHead = false;
      await this.pump(myRun);
    }
  }

  private async pump(myRun: number): Promise<void> {
    if (myRun !== this.runId) return;

    // Skip failed heads without waiting forever.
    for (;;) {
      if (myRun !== this.runId) return;
      const decision = headPlayDecision(this.state);
      if (decision.action === 'done') {
        this.events.onDone?.();
        return;
      }
      if (decision.action === 'wait') {
        this.waitingForHead = true;
        return;
      }
      if (decision.action === 'skip') {
        this.events.onError?.(
          new Error('segment prefetch failed'),
          decision.item,
        );
        this.state = advanceQueue(this.state);
        continue;
      }
      await this.playUri(decision.item, decision.playUri, myRun);
      return;
    }
  }

  private playUri(
    item: AudioQueueItem,
    playUri: string,
    myRun: number,
  ): Promise<void> {
    return new Promise((resolve) => {
      if (myRun !== this.runId) {
        resolve();
        return;
      }
      this.teardownPlayer();
      const player = createAudioPlayer({ uri: playUri }, { downloadFirst: false });
      this.player = player;
      this.state = setPlaying(this.state, true);
      this.events.onSegmentStart?.(item);

      this.statusSub = player.addListener(
        'playbackStatusUpdate',
        (status: AudioStatus) => {
          if (myRun !== this.runId) return;
          if (status.error) {
            this.events.onError?.(new Error(status.error), item);
            this.state = advanceQueue(this.state);
            this.teardownPlayer();
            void this.pump(myRun).then(resolve);
            return;
          }
          if (status.didJustFinish) {
            this.events.onSegmentEnd?.(item);
            this.state = advanceQueue(this.state);
            this.teardownPlayer();
            void this.pump(myRun).then(resolve);
          }
        },
      );
      player.play();
    });
  }

  private teardownPlayer(): void {
    this.statusSub?.remove();
    this.statusSub = null;
    if (this.player) {
      try {
        this.player.pause();
        this.player.remove();
      } catch {
        // already released
      }
      this.player = null;
    }
  }
}

/** Convenience: play a one-off list and resolve when the queue finishes. */
export function playAudioQueue(
  items: AudioQueueItem[],
  events?: PlaybackQueueEvents,
): PlaybackQueue {
  const q = new PlaybackQueue(items, events);
  void q.start();
  return q;
}
