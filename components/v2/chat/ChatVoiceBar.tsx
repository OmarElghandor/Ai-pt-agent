'use client';

import { useEffect, useRef, useState } from 'react';
import { useMicRecorder } from '@/hooks/useMicRecorder';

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
};

/**
 * Free-chat input. Mic uses Whisper with **no language hint**
 * so Portuguese, Egyptian, or a mix auto-detect.
 */
export function ChatVoiceBar({
  busy,
  onSend,
  onHint,
  hintBusy,
  hintLabel = 'ساعدني أرد',
  fillText,
  onFillConsumed,
  taskFocusKey,
  onRevealFlush,
}: Props) {
  const [mode, setMode] = useState<'voice' | 'text'>('voice');
  const [text, setText] = useState('');
  const [accentsOpen, setAccentsOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const micBtnRef = useRef<HTMLButtonElement | null>(null);
  // No language → Whisper auto-detect (PT / Egyptian / mix).
  const mic = useMicRecorder();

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

  async function toggleMic() {
    if (busy) return;
    if (mic.recording) {
      const transcript = await mic.stopAndTranscribe();
      if (transcript?.trim()) onSend(transcript.trim());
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

  return (
    <div className="border-t border-[var(--ft-border)] bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
      {onHint ? (
        <div className="mb-2 flex justify-center">
          <button
            type="button"
            disabled={busy || hintBusy}
            onClick={onHint}
            className="rounded-full border border-[var(--ft-border)] bg-[var(--ft-mist)] px-3 py-1 font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-ink)] disabled:opacity-50"
          >
            {hintBusy ? '…' : hintLabel}
          </button>
        </div>
      ) : null}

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
            <button
              type="button"
              onClick={() => setAccentsOpen((v) => !v)}
              className="h-10 w-10 rounded-full bg-[var(--ft-mist)] font-[family-name:var(--font-ft-pt)] text-[14px]"
              aria-label="حروف برتغالية"
            >
              ã
            </button>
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
          <button
            type="button"
            onClick={() => setMode('voice')}
            className="self-center font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]"
          >
            المايك
          </button>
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
            disabled={busy || mic.transcribing}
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
