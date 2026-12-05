'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatLine } from '@/lib/v2/chat/parsePtSpans';
import {
  CHAT_TASK_CARD_DELAY_MS,
  chatLinePaceDelayMs,
  prefersReducedMotion,
} from '@/components/v2/convo/paceDelay';
import {
  isChatTtsMuted,
  playLineScheduled,
  playStageSound,
  prefetchLine,
  stopChatTts,
  subscribePlayingSegment,
  subscribeSpokenReveal,
  waitLinePlayable,
  type PlayingSegment,
  type SpokenRevealCursor,
} from './ttsPlayback';
import type { ChatBlockCompleteData, ChatRepeatCardData } from './chatCards';

export type UseChatTurnRevealOpts = {
  lines: ChatLine[];
  streaming?: boolean;
  autoPlay?: boolean;
  task?: string | null;
  repeat?: ChatRepeatCardData | null;
  blockComplete?: ChatBlockCompleteData | null;
  flushSignal?: number;
  onCardReady?: () => void;
  /** When false, skip TTS (e.g. inactive history bubble). Default true when autoPlay. */
  enabled?: boolean;
};

export type ChatTurnRevealState = {
  visibleCount: number;
  showTyping: boolean;
  showCard: boolean;
  stageShown: boolean;
  fillerShown: boolean;
  visibleLines: ChatLine[];
  waitingMore: boolean;
  playingSegment: PlayingSegment;
  spokenReveal: SpokenRevealCursor;
  /** True after flush / force-show everything. */
  revealAll: boolean;
  flush: () => void;
  stopAudio: () => void;
};

function sleep(ms: number) {
  return Promise.resolve().then(
    () => new Promise<void>((r) => setTimeout(r, ms)),
  );
}

export function useChatTurnReveal({
  lines,
  streaming,
  autoPlay,
  task,
  repeat,
  blockComplete,
  flushSignal = 0,
  onCardReady,
  enabled = true,
}: UseChatTurnRevealOpts): ChatTurnRevealState {
  const [visibleCount, setVisibleCount] = useState(0);
  const [showTyping, setShowTyping] = useState(false);
  const [showCard, setShowCard] = useState(false);
  const [stageShown, setStageShown] = useState(!blockComplete);
  const [fillerShown, setFillerShown] = useState(!blockComplete);
  const [playingSegment, setPlayingSegment] = useState<PlayingSegment>(null);
  const [spokenReveal, setSpokenReveal] = useState<SpokenRevealCursor>(null);
  const [revealAll, setRevealAll] = useState(false);

  const cardReadyFired = useRef(false);
  const played = useRef(new Set<number>());
  const lineCompleteAt = useRef(new Map<number, number>());
  const prefetched = useRef(new Set<number>());
  const genRef = useRef(0);
  const visibleCountRef = useRef(0);
  const linesRef = useRef(lines);
  const streamingRef = useRef(streaming);
  const autoPlayRef = useRef(autoPlay);
  const runActiveRef = useRef(false);

  linesRef.current = lines;
  streamingRef.current = streaming;
  autoPlayRef.current = autoPlay;

  const stopAudio = useCallback(() => {
    stopChatTts();
  }, []);

  const flush = useCallback(() => {
    stopAudio();
    genRef.current += 1;
    runActiveRef.current = false;
    setVisibleCount(lines.length);
    visibleCountRef.current = lines.length;
    setShowTyping(false);
    setStageShown(true);
    setFillerShown(true);
    setShowCard(true);
    setRevealAll(true);
    setSpokenReveal({
      lineIndex: lines.length,
      spanIndex: Number.MAX_SAFE_INTEGER,
      wordThrough: Number.MAX_SAFE_INTEGER,
      wordCurrent: -1,
      showAll: true,
    });
  }, [lines.length, stopAudio]);

  useEffect(() => {
    if (flushSignal > 0) flush();
  }, [flushSignal, flush]);

  useEffect(() => subscribePlayingSegment(setPlayingSegment), []);
  useEffect(() => subscribeSpokenReveal(setSpokenReveal), []);

  const linesKey = lines.map((l) => l.text).join('\n');
  const resetKey = `${blockComplete?.stage ?? ''}:${linesKey.slice(0, 80)}`;
  const prevReset = useRef(resetKey);
  useEffect(() => {
    if (prevReset.current === resetKey) return;
    prevReset.current = resetKey;
    stopAudio();
    genRef.current += 1;
    runActiveRef.current = false;
    setVisibleCount(0);
    visibleCountRef.current = 0;
    setShowTyping(false);
    setShowCard(false);
    setStageShown(!blockComplete);
    setFillerShown(!blockComplete);
    setRevealAll(false);
    setSpokenReveal(null);
    cardReadyFired.current = false;
    played.current = new Set();
    lineCompleteAt.current = new Map();
    prefetched.current = new Set();
  }, [resetKey, blockComplete, stopAudio]);

  // Prefetch every finished line as soon as it appears (incl. N+1 while N plays).
  useEffect(() => {
    if (!enabled || !autoPlay) return;
    for (let i = 0; i < lines.length; i++) {
      if (prefetched.current.has(i)) continue;
      prefetched.current.add(i);
      if (!lineCompleteAt.current.has(i)) {
        lineCompleteAt.current.set(i, performance.now());
      }
      void prefetchLine(lines[i]!);
    }
  }, [lines, linesKey, enabled, autoPlay]);

  useEffect(() => {
    if (!enabled) return;
    if (!blockComplete || stageShown) return;
    setStageShown(true);
    void playStageSound();
    const t = setTimeout(
      () => setFillerShown(true),
      prefersReducedMotion() ? 0 : 400,
    );
    return () => clearTimeout(t);
  }, [blockComplete, stageShown, enabled]);

  // Reveal = playable loop: works during streaming and after.
  // Depends on resetKey (new turn) + fillerShown — not linesKey, so new
  // streamed lines don't cancel mid-playback (loop reads linesRef).
  useEffect(() => {
    if (!enabled) return;
    if (!fillerShown) return;

    const gen = genRef.current;
    let cancelled = false;
    runActiveRef.current = true;

    void (async () => {
      try {
        while (!cancelled && gen === genRef.current) {
          const currentLines = linesRef.current;
          const idx = visibleCountRef.current;

          if (idx >= currentLines.length) {
            if (!streamingRef.current) {
              setShowTyping(false);
              return;
            }
            setShowTyping(true);
            await sleep(60);
            continue;
          }

          const line = currentLines[idx]!;
          setShowTyping(true);

          if (autoPlayRef.current) {
            const ready = await waitLinePlayable(line);
            if (cancelled || gen !== genRef.current) return;

            // Prefetch N+1 if present
            if (idx + 1 < linesRef.current.length) {
              void prefetchLine(linesRef.current[idx + 1]!);
            }

            const revealLine = () => {
              if (cancelled || gen !== genRef.current) return;
              if (visibleCountRef.current > idx) return;
              setShowTyping(false);
              visibleCountRef.current = idx + 1;
              setVisibleCount(idx + 1);
            };

            // TTS failed / late, or muted → full line + paced reveal (no word lock).
            if (ready.skipAudio || isChatTtsMuted()) {
              setSpokenReveal({
                lineIndex: idx,
                spanIndex: Number.MAX_SAFE_INTEGER,
                wordThrough: Number.MAX_SAFE_INTEGER,
                wordCurrent: -1,
                showAll: true,
              });
              revealLine();
              played.current.add(idx);
              await sleep(chatLinePaceDelayMs(line.text.length));
              continue;
            }

            if (!played.current.has(idx)) {
              played.current.add(idx);
              await playLineScheduled(line, {
                lineIndex: idx,
                lineCompleteAt: lineCompleteAt.current.get(idx),
                ready,
                onSpeakStart: revealLine,
              });
              // Safety: if speak-start never fired, still reveal.
              revealLine();
            } else {
              revealLine();
            }
          } else {
            // No autoPlay (history / muted-path paced reveal): timed full line.
            await sleep(chatLinePaceDelayMs(line.text.length));
            if (cancelled || gen !== genRef.current) return;
            setSpokenReveal({
              lineIndex: idx,
              spanIndex: Number.MAX_SAFE_INTEGER,
              wordThrough: Number.MAX_SAFE_INTEGER,
              wordCurrent: -1,
              showAll: true,
            });
            setShowTyping(false);
            visibleCountRef.current = idx + 1;
            setVisibleCount(idx + 1);
          }

          if (cancelled || gen !== genRef.current) return;
        }
      } finally {
        if (gen === genRef.current) runActiveRef.current = false;
      }
    })();

    return () => {
      cancelled = true;
      runActiveRef.current = false;
    };
  }, [enabled, fillerShown, resetKey]);

  useEffect(() => {
    if (!enabled) return;
    if (streaming) return;
    if (!fillerShown) return;
    if (visibleCount < lines.length) return;
    if (!task && !repeat) {
      setShowCard(true);
      return;
    }
    if (showCard) return;
    const t = setTimeout(() => {
      setShowCard(true);
    }, prefersReducedMotion() ? 0 : CHAT_TASK_CARD_DELAY_MS);
    return () => clearTimeout(t);
  }, [
    streaming,
    visibleCount,
    lines.length,
    task,
    repeat,
    showCard,
    fillerShown,
    enabled,
  ]);

  useEffect(() => {
    if (!enabled) return;
    if (!showCard) return;
    if (cardReadyFired.current) return;
    if (!task && !repeat) return;
    cardReadyFired.current = true;
    onCardReady?.();
  }, [showCard, task, repeat, onCardReady, enabled]);

  const visibleLines = lines.slice(0, visibleCount);
  const waitingMore =
    showTyping ||
    (Boolean(streaming) && visibleCount === 0) ||
    (visibleCount < lines.length && enabled);

  return {
    visibleCount,
    showTyping,
    showCard,
    stageShown,
    fillerShown,
    visibleLines,
    waitingMore,
    playingSegment,
    spokenReveal,
    revealAll,
    flush,
    stopAudio,
  };
}
