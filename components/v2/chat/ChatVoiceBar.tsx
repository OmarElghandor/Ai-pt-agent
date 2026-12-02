'use client';

import { useEffect, useRef, useState } from 'react';
import { useMicRecorder } from '@/hooks/useMicRecorder';
import {
  isChatTtsSpeaking,
  stopChatTts,
  subscribeChatTtsSpeaking,
} from './ttsPlayback';

const ACCENTS = [
  'à',
  'á',
  'â',
  'ã',
  'ç',
  'é',
  'ê',
  'í',
  'ó',
  'ô',
  'õ',
  'ú',
];

type Props = {
  busy: boolean;
  /** True while Nour is thinking (disable mic; barge-in still allowed while speaking). */
  thinking?: boolean;
  onSend: (text: string) => void;
  /** C6: hint button */
  onHint?: () => void;
  hintBusy?: boolean;
  hintLabel?: string;
  fillText?: string | null;
  onFillConsumed?: () => void;
  /** Bumps when a new open `<task>` arrives — focus mic/input. */
  taskFocusKey?: string | null;
  /** Flush paced Nour lines when the learner starts typing / focusing. */
  onRevealFlush?: () => void;
  /** Barge-in: stop TTS before recording. */
  onBargeIn?: () => void;
  /** Voice-mode dock chrome (large mic + keyboard) vs chat dock. */
  layout?: 'voice' | 'chat';
  /** Notify parent of mic recording / stream for the orb. */
  onListeningChange?: (
    listening: boolean,
    stream: MediaStream | null,
  ) => void;
};

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Free-chat input. Mic uses Whisper with **no language hint**
 * so Portuguese, Egyptian, or a mix auto-detect.
 */
export function ChatVoiceBar({
  busy,
  thinking = false,
  onSend,
  onHint,
  hintBusy,
  hintLabel = 'ساعدني أرد',
  fillText,
  onFillConsumed,
  taskFocusKey,
  onRevealFlush,
  onBargeIn,
  layout = 'chat',
  onListeningChange,
}: Props) {
  const [mode, setMode] = useState<'voice' | 'text'>('voice');
  const [text, setText] = useState('');
  const [accentsOpen, setAccentsOpen] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [ttsSpeaking, setTtsSpeaking] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const micBtnRef = useRef<HTMLButtonElement | null>(null);
  const mic = useMicRecorder();

  useEffect(() => subscribeChatTtsSpeaking(setTtsSpeaking), []);

  useEffect(() => {
    if (!fillText?.trim()) return;
    setText(fillText);
    setMode('text');
    onFillConsumed?.();
  }, [fillText, onFillConsumed]);

  useEffect(() => {
    if (!taskFocusKey) return;
    if (mode === 'text') {
      textareaRef.current?.focus();
    } else {
      micBtnRef.current?.focus();
    }
  }, [taskFocusKey, mode]);

  useEffect(() => {
    if (!mic.recording) {
      setElapsed(0);
      onListeningChange?.(false, null);
      return;
    }
    onListeningChange?.(true, mic.getStream());
    const started = Date.now();
    const id = window.setInterval(() => {
      setElapsed(Math.floor((Date.now() - started) / 1000));
      onListeningChange?.(true, mic.getStream());
    }, 250);
    return () => clearInterval(id);
  }, [mic.recording, mic, onListeningChange]);

  const micDisabled =
    mic.transcribing ||
    (thinking && !mic.recording && !ttsSpeaking && !isChatTtsSpeaking());

  async function toggleMic() {
    if (mic.recording) {
      const transcript = await mic.stopAndTranscribe();
      if (transcript?.trim()) onSend(transcript.trim());
      return;
    }
    if (mic.transcribing) return;

    // Barge-in: stop Nour's audio, then record.
    if (ttsSpeaking || isChatTtsSpeaking()) {
      stopChatTts();
      onBargeIn?.();
      onRevealFlush?.();
    } else if (thinking) {
      return;
    }

    await mic.start();
  }

  function submitText() {
    const t = text.trim();
    if (!t || busy) return;
    setText('');
    onSend(t);
  }

  const statusLabel = mic.transcribing
    ? 'بنحوّل لكلام…'
    : mic.recording
      ? `${formatTimer(elapsed)} · اضغط عشان تبعت`
      : 'اضغط واتكلم';

  const hintButton =
    onHint ? (
      <div className="mb-2 flex justify-center">
        <button
          type="button"
          disabled={busy || hintBusy || thinking}
          onClick={onHint}
          className={[
            'inline-flex items-center gap-1 font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-ink)] disabled:opacity-50',
            layout === 'voice'
              ? 'rounded-full border border-[var(--ft-border)] bg-white px-3 py-1.5 shadow-sm'
              : 'rounded-full border border-[var(--ft-border)] bg-[var(--ft-mist)] px-3 py-1',
          ].join(' ')}
        >
          {layout === 'voice' ? (
            <span className="material-symbols-rounded text-[16px] text-[var(--ft-sage)]">
              lightbulb
            </span>
          ) : null}
          {hintBusy ? '…' : hintLabel}
        </button>
      </div>
    ) : null;

  if (layout === 'voice' && mode === 'voice') {
    return (
      <div className="border-t border-[var(--ft-border)] bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 shadow-[var(--ft-shadow-dock)]">
        {hintButton}
        {mic.error ? (
          <p
            dir="rtl"
            className="mb-1 text-center font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-correction-text)]"
          >
            {mic.error}
          </p>
        ) : null}
        <div className="relative flex items-center justify-center gap-6 py-1">
          <div className="w-11" aria-hidden />
          <div className="relative">
            {mic.recording ? (
              <div
                className="ft-orb-pulse-ring pointer-events-none absolute inset-[-8px] rounded-full border-2 border-[var(--ft-sage)]/35"
                aria-hidden
              />
            ) : null}
            <button
              ref={micBtnRef}
              type="button"
              disabled={micDisabled}
              onClick={() => void toggleMic()}
              className={[
                'relative flex h-16 w-16 items-center justify-center rounded-full text-white shadow-[var(--ft-shadow-mic)]',
                'bg-gradient-to-br from-[var(--ft-sage)] to-[var(--ft-sage-dark)]',
                mic.recording ? 'ring-2 ring-[var(--ft-correction)]' : '',
                'disabled:opacity-50',
              ].join(' ')}
              aria-label={mic.recording ? 'وقف التسجيل' : 'اضغط للتحدث'}
            >
              <span className="material-symbols-rounded text-[32px]">
                {mic.transcribing
                  ? 'progress_activity'
                  : mic.recording
                    ? 'stop'
                    : 'mic'}
              </span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              onRevealFlush?.();
              setMode('text');
            }}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--ft-mist)] text-[var(--ft-text-secondary)] shadow-sm"
            aria-label="افتح الكتابة"
          >
            <span className="material-symbols-rounded text-[22px]">keyboard</span>
          </button>
        </div>
        <p
          dir="rtl"
          className="mt-2 text-center font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]"
        >
          {statusLabel}
        </p>
      </div>
    );
  }

  return (
    <div className="border-t border-[var(--ft-border)] bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
      {hintButton}

      {mode === 'text' ? (
        <div className="flex flex-col gap-2">
          {accentsOpen ? (
            <div className="flex flex-wrap gap-1">
              {ACCENTS.map((a) => (
                <button
                  key={a}
                  type="button"
                  className="h-8 min-w-8 rounded-lg bg-[var(--ft-mist)] font-[family-name:var(--font-ft-pt)] text-[14px]"
                  onClick={() => setText((t) => t + a)}
                >
                  {a}
                </button>
              ))}
            </div>
          ) : null}
          <div className="flex items-end gap-2">
            {layout === 'voice' ? (
              <button
                type="button"
                onClick={() => setMode('voice')}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ft-mist)] text-[var(--ft-sage)]"
                aria-label="المايك"
              >
                <span className="material-symbols-rounded text-[22px]">mic</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAccentsOpen((v) => !v)}
                className="h-10 w-10 rounded-full bg-[var(--ft-mist)] font-[family-name:var(--font-ft-pt)] text-[14px]"
                aria-label="حروف برتغالية"
              >
                ã
              </button>
            )}
            {layout === 'voice' ? (
              <button
                type="button"
                onClick={() => setAccentsOpen((v) => !v)}
                className="h-10 w-10 rounded-full bg-[var(--ft-mist)] font-[family-name:var(--font-ft-pt)] text-[14px]"
                aria-label="حروف برتغالية"
              >
                ã
              </button>
            ) : null}
            <textarea
              ref={textareaRef}
              dir="auto"
              rows={2}
              value={text}
              disabled={busy}
              onFocus={() => onRevealFlush?.()}
              onChange={(e) => {
                onRevealFlush?.();
                setText(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submitText();
                }
              }}
              placeholder="اكتب بالبرتغالي أو بالعربي…"
              className="min-h-10 flex-1 resize-none rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-mist)]/40 px-3 py-2 font-[family-name:var(--font-ft-ar)] text-[15px] outline-none focus:ring-2 focus:ring-[var(--ft-sage)]"
            />
            <button
              type="button"
              disabled={busy || !text.trim()}
              onClick={submitText}
              className="h-10 rounded-full bg-[var(--ft-sage)] px-4 font-[family-name:var(--font-ft-ar)] text-[14px] text-white disabled:opacity-50"
            >
              ابعت
            </button>
          </div>
          {layout === 'chat' ? (
            <button
              type="button"
              onClick={() => setMode('voice')}
              className="self-center font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]"
            >
              المايك
            </button>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2">
          {mic.error ? (
            <p
              dir="rtl"
              className="font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-correction-text)]"
            >
              {mic.error}
            </p>
          ) : null}
          <button
            ref={micBtnRef}
            type="button"
            disabled={micDisabled}
            onClick={() => void toggleMic()}
            className={[
              'flex h-16 w-16 items-center justify-center rounded-full text-white shadow-[var(--ft-shadow-soft)]',
              mic.recording ? 'bg-[var(--ft-correction)]' : 'bg-[var(--ft-sage)]',
              'disabled:opacity-50',
            ].join(' ')}
            aria-label={mic.recording ? 'وقف التسجيل' : 'سجّل'}
          >
            <span className="material-symbols-rounded text-[32px]">
              {mic.transcribing
                ? 'progress_activity'
                : mic.recording
                  ? 'stop'
                  : 'mic'}
            </span>
          </button>
          <p
            dir="rtl"
            className="font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]"
          >
            {statusLabel}
          </p>
          <button
            type="button"
            onClick={() => setMode('text')}
            className="font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]"
          >
            اكتب
          </button>
        </div>
      )}
    </div>
  );
}
