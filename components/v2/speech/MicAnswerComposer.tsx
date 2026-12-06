'use client';

import {
  useCallback,
  useEffect,
  useState,
  type RefObject,
} from 'react';
import { useMicRecorder } from '@/hooks/useMicRecorder';
import {
  ARABIC_COACH_EG,
  CANT_SPEAK_EG,
  LISTENING_EG,
  PREFER_TYPE_LABEL_EG,
  TRANSCRIBING_EG,
  UNCLEAR_COACH_EG,
  nextUnclearState,
  type SpeechExpectLang,
} from '@/lib/v2/speech';

export type MicUnclearInfo = {
  kind: 'unclear' | 'arabic' | 'error';
  message: string;
  preferType: boolean;
};

type Props = {
  /** Whisper language hint. Empty/undefined = auto-detect (free chat). */
  language?: string;
  sttPrompt?: string;
  expectLang?: SpeechExpectLang;
  disabled?: boolean;
  onTranscript: (text: string) => void;
  onUnclear?: (info: MicUnclearInfo) => void;
  onCantSpeak: () => void;
  onPreferType?: () => void;
  /** Called right before recording starts (e.g. barge-in stop TTS). */
  onBeforeRecord?: () => void;
  onListeningChange?: (
    listening: boolean,
    stream: MediaStream | null,
  ) => void;
  /** Compact = full-width primary button (review / lesson). Circle = round mic. */
  variant?: 'bar' | 'circle';
  /** Hide the «مش قادر أتكلم» link (host provides its own type toggle). */
  hideCantSpeak?: boolean;
  className?: string;
  /** Optional ref to the mic button for focus. */
  micButtonRef?: RefObject<HTMLButtonElement | null>;
};

/**
 * Shared mic → STT → auto-send pipeline (22 §3).
 * One composer for lesson questions, review chat, and custom lessons.
 */
export function MicAnswerComposer({
  language,
  sttPrompt,
  expectLang,
  disabled,
  onTranscript,
  onUnclear,
  onCantSpeak,
  onPreferType,
  onBeforeRecord,
  onListeningChange,
  variant = 'bar',
  hideCantSpeak = false,
  className,
  micButtonRef,
}: Props) {
  const mic = useMicRecorder(language ? { language } : undefined);
  const [unclearCount, setUnclearCount] = useState(0);
  const [preferType, setPreferType] = useState(false);
  const [statusEg, setStatusEg] = useState<string | null>(null);

  useEffect(() => {
    if (!mic.recording) {
      onListeningChange?.(false, null);
      return;
    }
    onListeningChange?.(true, mic.getStream());
    const id = window.setInterval(() => {
      onListeningChange?.(true, mic.getStream());
    }, 250);
    return () => clearInterval(id);
  }, [mic.recording, mic, onListeningChange]);

  const handleFail = useCallback(
    (kind: 'unclear' | 'arabic' | 'error', message: string) => {
      if (kind === 'arabic') {
        setStatusEg(message || ARABIC_COACH_EG);
        onUnclear?.({ kind, message: message || ARABIC_COACH_EG, preferType });
        return;
      }
      if (kind === 'error') {
        setStatusEg(message);
        onUnclear?.({ kind, message, preferType });
        return;
      }
      const next = nextUnclearState(unclearCount);
      setUnclearCount(next.count);
      setPreferType(next.preferType);
      const msg = message || UNCLEAR_COACH_EG;
      setStatusEg(msg);
      onUnclear?.({ kind, message: msg, preferType: next.preferType });
      if (next.preferType) onPreferType?.();
    },
    [unclearCount, preferType, onUnclear, onPreferType],
  );

  const toggle = useCallback(async () => {
    if (disabled) return;
    if (mic.transcribing) return;

    if (mic.recording) {
      setStatusEg(TRANSCRIBING_EG);
      const result = await mic.stopAndTranscribeDetailed({
        prompt: sttPrompt,
        expectLang:
          expectLang ??
          (language?.toLowerCase().startsWith('pt') ? 'pt' : 'any'),
      });
      if (result.ok) {
        setUnclearCount(0);
        setPreferType(false);
        setStatusEg(null);
        mic.setError(null);
        onTranscript(result.text);
        return;
      }
      handleFail(result.kind, result.message);
      return;
    }

    onBeforeRecord?.();
    setStatusEg(LISTENING_EG);
    await mic.start();
  }, [
    disabled,
    mic,
    sttPrompt,
    expectLang,
    language,
    onTranscript,
    onBeforeRecord,
    handleFail,
  ]);

  const status =
    statusEg ??
    (mic.transcribing
      ? TRANSCRIBING_EG
      : mic.recording
        ? LISTENING_EG
        : null);

  const micDisabled = Boolean(disabled || mic.transcribing);

  return (
    <div className={['space-y-3', className].filter(Boolean).join(' ')}>
      {variant === 'circle' ? (
        <div className="flex flex-col items-center gap-3">
          <button
            ref={micButtonRef}
            type="button"
            disabled={micDisabled}
            onClick={() => void toggle()}
            className={[
              'flex h-16 w-16 items-center justify-center rounded-full text-2xl text-white shadow-[var(--shadow-v2-soft)]',
              mic.recording ? 'bg-v2-attention' : 'bg-v2-action',
              'disabled:opacity-40',
            ].join(' ')}
            aria-label={mic.recording ? 'وقف التسجيل' : 'سجّل'}
            aria-pressed={mic.recording}
          >
            {mic.transcribing ? '…' : mic.recording ? '■' : '●'}
          </button>
        </div>
      ) : (
        <button
          ref={micButtonRef}
          type="button"
          disabled={micDisabled}
          onClick={() => void toggle()}
          className={[
            'flex w-full min-h-12 items-center justify-center gap-2 rounded-2xl font-[family-name:var(--font-v2-arabic)] text-sm font-bold disabled:opacity-40',
            mic.recording
              ? 'bg-v2-warning-panel text-v2-warning-text'
              : 'bg-v2-primary text-v2-on-primary',
          ].join(' ')}
          aria-pressed={mic.recording}
        >
          {mic.transcribing
            ? TRANSCRIBING_EG
            : mic.recording
              ? LISTENING_EG
              : 'اضغط للتسجيل'}
        </button>
      )}

      {status && variant === 'circle' ? (
        <p className="text-center font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
          {status}
        </p>
      ) : null}

      {mic.error && !statusEg ? (
        <p className="text-center font-[family-name:var(--font-v2-arabic)] text-sm text-v2-attention">
          {mic.error}
        </p>
      ) : null}

      {statusEg ? (
        <p className="text-center font-[family-name:var(--font-v2-arabic)] text-sm text-v2-attention">
          {statusEg}
        </p>
      ) : null}

      {preferType ? (
        <button
          type="button"
          onClick={() => {
            onPreferType?.();
            onCantSpeak();
          }}
          disabled={disabled}
          className="w-full rounded-2xl border border-v2-rule bg-white py-2.5 font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-primary"
        >
          {PREFER_TYPE_LABEL_EG}
        </button>
      ) : null}

      {!hideCantSpeak ? (
        <button
          type="button"
          onClick={onCantSpeak}
          disabled={disabled}
          className="w-full py-2 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted underline-offset-2 hover:underline"
        >
          {CANT_SPEAK_EG}
        </button>
      ) : null}
    </div>
  );
}
