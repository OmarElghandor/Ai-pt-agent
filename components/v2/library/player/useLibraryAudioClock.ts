'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  findLineIndexAtTime,
  resolveClockState,
  type ClockLine,
  type ClockState,
} from '@/lib/v2/library/player/resolveClockState';

export type LibraryClockMode = 'audio' | 'fixture';

export type UseLibraryAudioClockOptions = {
  mode: LibraryClockMode;
  lines: ClockLine[];
  /** Required when mode === 'audio'. */
  audioRef?: React.RefObject<HTMLAudioElement | null>;
  /** Fixture total duration in seconds (mode === 'fixture'). */
  durationS?: number;
  /** Playback rate (speed). Default 1. */
  rate?: number;
};

export type LibraryAudioClock = ClockState & {
  currentTime: number;
  duration: number;
  playing: boolean;
  paused: boolean;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  seek: (target: number | { lineIndex: number }) => void;
  setRate: (rate: number) => void;
};

export function useLibraryAudioClock(
  opts: UseLibraryAudioClockOptions,
): LibraryAudioClock {
  const { mode, lines, audioRef, durationS = 0, rate: initialRate = 1 } = opts;
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRateState] = useState(initialRate);
  const lastHighlightRef = useRef<string | null>(null);
  const rafRef = useRef<number | null>(null);
  const fixtureStartRef = useRef<number | null>(null);
  const fixtureOffsetRef = useRef(0);

  const duration =
    mode === 'audio'
      ? (audioRef?.current?.duration && Number.isFinite(audioRef.current.duration)
          ? audioRef.current.duration
          : durationS)
      : durationS;

  const paused = !playing;

  const state = resolveClockState(currentTime, lines, {
    paused,
    lastHighlightSpeaker: lastHighlightRef.current,
  });

  useEffect(() => {
    if (state.highlightSpeaker) {
      lastHighlightRef.current = state.highlightSpeaker;
    }
  }, [state.highlightSpeaker]);

  const tickFixture = useCallback(() => {
    if (fixtureStartRef.current == null) return;
    const elapsed =
      (performance.now() - fixtureStartRef.current) / 1000 * rate +
      fixtureOffsetRef.current;
    if (elapsed >= durationS) {
      setCurrentTime(durationS);
      setPlaying(false);
      fixtureStartRef.current = null;
      return;
    }
    setCurrentTime(elapsed);
    rafRef.current = requestAnimationFrame(tickFixture);
  }, [durationS, rate]);

  useEffect(() => {
    if (mode !== 'audio' || !audioRef?.current) return;
    const el = audioRef.current;
    const onTime = () => setCurrentTime(el.currentTime);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => setPlaying(false);
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('ended', onEnded);
    return () => {
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('ended', onEnded);
    };
  }, [mode, audioRef]);

  useEffect(() => {
    if (mode !== 'fixture') return;
    if (playing) {
      fixtureStartRef.current = performance.now();
      rafRef.current = requestAnimationFrame(tickFixture);
    } else {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      fixtureOffsetRef.current = currentTime;
      fixtureStartRef.current = null;
    }
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
    // Intentionally omit currentTime from deps when starting play.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, mode, tickFixture]);

  const play = useCallback(() => {
    if (mode === 'audio' && audioRef?.current) {
      void audioRef.current.play();
      return;
    }
    if (currentTime >= durationS) {
      fixtureOffsetRef.current = 0;
      setCurrentTime(0);
    }
    setPlaying(true);
  }, [mode, audioRef, currentTime, durationS]);

  const pause = useCallback(() => {
    if (mode === 'audio' && audioRef?.current) {
      audioRef.current.pause();
      return;
    }
    setPlaying(false);
  }, [mode, audioRef]);

  const toggle = useCallback(() => {
    if (playing) pause();
    else play();
  }, [playing, play, pause]);

  const seek = useCallback(
    (target: number | { lineIndex: number }) => {
      let t: number;
      if (typeof target === 'number') t = target;
      else {
        const line = lines[target.lineIndex];
        t = line?.timing.start ?? 0;
      }
      t = Math.max(0, Math.min(t, duration || durationS || t));
      if (mode === 'audio' && audioRef?.current) {
        audioRef.current.currentTime = t;
      }
      fixtureOffsetRef.current = t;
      fixtureStartRef.current = playing ? performance.now() : null;
      setCurrentTime(t);
      const next = resolveClockState(t, lines, {
        paused: !playing,
        lastHighlightSpeaker: lastHighlightRef.current,
      });
      if (next.highlightSpeaker) lastHighlightRef.current = next.highlightSpeaker;
      else if (!next.isShortLine && next.activeSpeaker) {
        lastHighlightRef.current = next.activeSpeaker;
      }
    },
    [lines, duration, durationS, mode, audioRef, playing],
  );

  const setRate = useCallback(
    (r: number) => {
      setRateState(r);
      if (mode === 'audio' && audioRef?.current) {
        audioRef.current.playbackRate = r;
      }
      if (mode === 'fixture' && playing) {
        fixtureOffsetRef.current = currentTime;
        fixtureStartRef.current = performance.now();
      }
    },
    [mode, audioRef, playing, currentTime],
  );

  return {
    ...state,
    currentTime,
    duration: duration || durationS,
    playing,
    paused,
    play,
    pause,
    toggle,
    seek,
    setRate,
  };
}

export { findLineIndexAtTime };
