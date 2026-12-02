'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatLine } from '@/lib/v2/chat/parsePtSpans';
import {
  CHAT_TASK_CARD_DELAY_MS,
  chatLinePaceDelayMs,
  prefersReducedMotion,
} from '@/components/v2/convo/paceDelay';
import { playChatLineAudio, playStageSound, stopChatTts } from './ttsPlayback';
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
  flush: () => void;
  stopAudio: () => void;
};

function sleep(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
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
  const pacingRef = useRef(false);
  const cardReadyFired = useRef(false);
  const played = useRef(new Set<string>());
  const audioQueue = useRef(Promise.resolve());

  const stopAudio = useCallback(() => {
    stopChatTts();
    audioQueue.current = Promise.resolve();
  }, []);

  const flush = useCallback(() => {
    stopAudio();
    setVisibleCount(lines.length);
    setShowTyping(false);
    setStageShown(true);
    setFillerShown(true);
    setShowCard(true);
    pacingRef.current = false;
  }, [lines.length, stopAudio]);

  useEffect(() => {
    if (flushSignal > 0) flush();
  }, [flushSignal, flush]);

  const linesKey = lines.map((l) => l.text).join('\n');
  const resetKey = `${blockComplete?.stage ?? ''}:${linesKey.slice(0, 80)}`;
  const prevReset = useRef(resetKey);
  useEffect(() => {
    if (prevReset.current === resetKey) return;
    prevReset.current = resetKey;
    stopAudio();
    setVisibleCount(0);
    setShowTyping(false);
    setShowCard(false);
    setStageShown(!blockComplete);
    setFillerShown(!blockComplete);
    cardReadyFired.current = false;
    played.current = new Set();
    pacingRef.current = false;
  }, [resetKey, blockComplete, stopAudio]);

  const playLine = useCallback(
    (line: ChatLine) => {
      if (!enabled || !autoPlay) return Promise.resolve();
      const key = `${line.kind}:${line.text}`;
      if (played.current.has(key)) return Promise.resolve();
      played.current.add(key);
      const run = audioQueue.current.then(() => playChatLineAudio(line));
      audioQueue.current = run.catch(() => undefined);
      return audioQueue.current;
    },
    [autoPlay, enabled],
  );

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

  useEffect(() => {
    if (!enabled) return;
    if (!fillerShown) return;
    if (lines.length === 0) return;
    if (visibleCount > 0) return;
    setVisibleCount(1);
    void playLine(lines[0]!);
  }, [lines, visibleCount, fillerShown, playLine, enabled]);

  useEffect(() => {
    if (!enabled) return;
    if (!fillerShown) return;
    if (streaming) {
      setShowTyping(lines.length > visibleCount && visibleCount > 0);
    }
  }, [streaming, lines.length, visibleCount, fillerShown, enabled]);

  useEffect(() => {
    if (!enabled) return;
    if (!fillerShown) return;
    if (streaming) return;
    if (pacingRef.current) return;
    if (lines.length <= 1) {
      setShowTyping(false);
      if (lines.length === 1 && visibleCount < 1) setVisibleCount(1);
      return;
    }

    let cancelled = false;
    pacingRef.current = true;

    void (async () => {
      setVisibleCount((c) => {
        if (c < 1 && lines.length > 0) {
          void playLine(lines[0]!);
          return 1;
        }
        return c;
      });

      for (let i = 1; i < lines.length; i++) {
        if (cancelled) return;
        const line = lines[i]!;
        setShowTyping(true);
        if (autoPlay) {
          await audioQueue.current.catch(() => undefined);
        } else {
          await sleep(chatLinePaceDelayMs(line.text.length));
        }
        if (cancelled) return;
        setShowTyping(false);
        setVisibleCount(i + 1);
        void playLine(line);
        if (autoPlay) {
          await sleep(Math.min(400, chatLinePaceDelayMs(line.text.length)));
        }
      }
      pacingRef.current = false;
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streaming, fillerShown, linesKey, autoPlay, playLine, enabled]);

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
    (Boolean(streaming) && visibleCount === 0 && lines.length === 0);

  return {
    visibleCount,
    showTyping,
    showCard,
    stageShown,
    fillerShown,
    visibleLines,
    waitingMore,
    flush,
    stopAudio,
  };
}
