import { useCallback, useEffect, useRef, useState } from 'react';
import type { SpeechExpectLang } from '@a-z-talkie/shared/speech';
import { MicRecorder } from './recorder';

export type MicPhase = 'idle' | 'preparing' | 'recording' | 'transcribing';
export type MicChannel = 'default' | 'arabic';
export type MicUiError = { key: string; canOpenSettings?: boolean };

export type MicStartOpts = {
  language?: string;
  expectLang?: SpeechExpectLang;
  prompt?: string;
  channel?: MicChannel;
};

export type UseMobileMicOpts = {
  disabled?: boolean;
  onBeforeStart?: () => void;
  onTranscript: (text: string, channel: MicChannel) => void;
  onError?: (err: MicUiError) => void;
  onStateChange?: (state: {
    phase: MicPhase;
    level: number;
    channel: MicChannel | null;
  }) => void;
};

/**
 * Shared tap-to-start / tap-to-stop mic hook with generation-guarded async
 * cancellation, live metering, elapsed timer, and structured error mapping.
 */
export function useMobileMic({
  disabled,
  onBeforeStart,
  onTranscript,
  onError,
  onStateChange,
}: UseMobileMicOpts) {
  const [phase, setPhase] = useState<MicPhase>('idle');
  const [level, setLevel] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [channel, setChannel] = useState<MicChannel | null>(null);
  const [error, setError] = useState<MicUiError | null>(null);

  const recorderRef = useRef<MicRecorder | null>(null);
  const phaseRef = useRef<MicPhase>('idle');
  const channelRef = useRef<MicChannel | null>(null);
  const genRef = useRef(0);
  const elapsedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const onBeforeStartRef = useRef(onBeforeStart);
  const onTranscriptRef = useRef(onTranscript);
  const onErrorRef = useRef(onError);
  const onStateChangeRef = useRef(onStateChange);
  const disabledRef = useRef(Boolean(disabled));

  onBeforeStartRef.current = onBeforeStart;
  onTranscriptRef.current = onTranscript;
  onErrorRef.current = onError;
  onStateChangeRef.current = onStateChange;
  disabledRef.current = Boolean(disabled);

  const setPhaseSync = useCallback((next: MicPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const setChannelSync = useCallback((next: MicChannel | null) => {
    channelRef.current = next;
    setChannel(next);
  }, []);

  const stopElapsedTimer = useCallback(() => {
    if (elapsedTimerRef.current) {
      clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
  }, []);

  const emitError = useCallback((next: MicUiError) => {
    setError(next);
    onErrorRef.current?.(next);
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const cancel = useCallback(() => {
    genRef.current += 1;
    stopElapsedTimer();
    setLevel(0);
    setElapsedSec(0);
    setPhaseSync('idle');
    setChannelSync(null);
    const rec = recorderRef.current;
    recorderRef.current = null;
    if (rec) {
      void rec.cancel();
    }
  }, [setChannelSync, setPhaseSync, stopElapsedTimer]);

  const start = useCallback(
    async (startOpts: MicStartOpts = {}) => {
      if (disabledRef.current || phaseRef.current !== 'idle') return;
      const nextChannel: MicChannel = startOpts.channel ?? 'default';
      onBeforeStartRef.current?.();
      setError(null);
      setElapsedSec(0);
      setLevel(0);
      setPhaseSync('preparing');
      setChannelSync(nextChannel);

      const myGen = ++genRef.current;
      const rec = new MicRecorder({
        language: startOpts.language,
        expectLang: startOpts.expectLang ?? 'pt',
        prompt: startOpts.prompt,
        onLevel: (v) => {
          if (genRef.current === myGen) setLevel(v);
        },
      });
      recorderRef.current = rec;

      try {
        await rec.start();
        if (genRef.current !== myGen) {
          void rec.cancel();
          return;
        }
        setPhaseSync('recording');
        stopElapsedTimer();
        elapsedTimerRef.current = setInterval(() => {
          if (genRef.current !== myGen) return;
          setElapsedSec((s) => s + 1);
        }, 1000);
      } catch (err) {
        if (genRef.current !== myGen) return;
        recorderRef.current = null;
        stopElapsedTimer();
        setLevel(0);
        setElapsedSec(0);
        setPhaseSync('idle');
        setChannelSync(null);
        const message = err instanceof Error ? err.message : '';
        if (message === 'microphone_permission_blocked') {
          emitError({ key: 'practice.micDenied', canOpenSettings: true });
        } else if (message === 'microphone_permission_denied') {
          emitError({ key: 'practice.micDenied', canOpenSettings: false });
        } else {
          emitError({ key: 'practice.sttError' });
        }
      }
    },
    [emitError, setChannelSync, setPhaseSync, stopElapsedTimer],
  );

  const stop = useCallback(async () => {
    if (phaseRef.current === 'preparing') {
      cancel();
      return;
    }
    const rec = recorderRef.current;
    if (phaseRef.current !== 'recording' || !rec) return;

    const myGen = genRef.current;
    const activeChannel = channelRef.current ?? 'default';
    recorderRef.current = null;
    stopElapsedTimer();
    setLevel(0);
    setPhaseSync('transcribing');

    try {
      const result = await rec.stopAndTranscribe();
      if (genRef.current !== myGen) return;

      setElapsedSec(0);
      setPhaseSync('idle');
      setChannelSync(null);

      if (result.ok && result.text.trim()) {
        setError(null);
        onTranscriptRef.current(result.text.trim(), activeChannel);
        return;
      }

      if (result.ok) {
        emitError({ key: 'practice.unclear' });
        return;
      }

      if (result.kind === 'too_short') {
        emitError({ key: 'practice.tooShort' });
      } else if (result.kind === 'unclear') {
        emitError({ key: 'practice.unclear' });
      } else if (result.kind === 'arabic') {
        emitError({ key: 'practice.arabicHeard' });
      } else if (result.kind === 'permission') {
        emitError({
          key: 'practice.micDenied',
          canOpenSettings: result.canAskAgain === false,
        });
      } else if (
        result.kind === 'stt' &&
        (result.code === 'LIMIT_REACHED' || result.message === 'LIMIT_REACHED')
      ) {
        emitError({ key: 'errors.LIMIT_REACHED' });
      } else if (
        result.kind === 'stt' &&
        (result.code === 'UNAUTHORIZED' || result.message === 'UNAUTHORIZED')
      ) {
        emitError({ key: 'errors.UNAUTHORIZED' });
      } else {
        emitError({ key: 'practice.sttError' });
      }
    } catch {
      if (genRef.current !== myGen) return;
      setElapsedSec(0);
      setPhaseSync('idle');
      setChannelSync(null);
      emitError({ key: 'practice.sttError' });
    }
  }, [cancel, emitError, setChannelSync, setPhaseSync, stopElapsedTimer]);

  const toggle = useCallback(
    async (startOpts: MicStartOpts = {}) => {
      const targetChannel: MicChannel = startOpts.channel ?? 'default';
      if (
        phaseRef.current === 'recording' ||
        phaseRef.current === 'preparing'
      ) {
        if (!channelRef.current || channelRef.current === targetChannel) {
          await stop();
        } else {
          cancel();
          await start(startOpts);
        }
        return;
      }
      if (phaseRef.current === 'idle') {
        await start(startOpts);
      }
    },
    [cancel, start, stop],
  );

  useEffect(() => {
    onStateChangeRef.current?.({ phase, level, channel });
  }, [phase, level, channel]);

  useEffect(() => {
    return () => {
      genRef.current += 1;
      if (elapsedTimerRef.current) {
        clearInterval(elapsedTimerRef.current);
        elapsedTimerRef.current = null;
      }
      const rec = recorderRef.current;
      recorderRef.current = null;
      if (rec) {
        void rec.cancel();
      }
    };
  }, []);

  return {
    phase,
    level,
    elapsedSec,
    channel,
    error,
    start,
    stop,
    toggle,
    cancel,
    clearError,
  };
}
