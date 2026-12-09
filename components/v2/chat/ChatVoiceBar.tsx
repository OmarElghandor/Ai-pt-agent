'use client';

import { useEffect, useRef, useState } from 'react';
import { MicAnswerComposer } from '@/components/v2/speech/MicAnswerComposer';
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

export type ChatVoiceBarSendMeta = {
  via: 'voice' | 'text';
};

type Props = {
  busy: boolean;
  /** True while Nour is thinking (disable mic; barge-in still allowed while speaking). */
  thinking?: boolean;
  onSend: (text: string, meta?: ChatVoiceBarSendMeta) => void;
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
  /**
   * Whisper language for answer turns. Custom lessons pass `pt-PT`.
   * Free chat omits it (auto-detect).
   */
  sttLanguage?: string;
  /** Vocab window words only — never the expected sentence. */
  sttPrompt?: string;
};

/**
 * Free-chat / custom-lesson input. Mic goes through the shared
 * MicAnswerComposer pipeline (22 §3).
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
  sttLanguage,
  sttPrompt,
}: Props) {
  const [mode, setMode] = useState<'voice' | 'text'>('voice');
  const [text, setText] = useState('');
  const [accentsOpen, setAccentsOpen] = useState(false);
  const [ttsSpeaking, setTtsSpeaking] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const micBtnRef = useRef<HTMLButtonElement | null>(null);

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

  const micDisabled =
    busy || (thinking && !ttsSpeaking && !isChatTtsSpeaking());

  function bargeInBeforeRecord() {
    if (ttsSpeaking || isChatTtsSpeaking()) {
      stopChatTts();
      onBargeIn?.();
      onRevealFlush?.();
    }
  }

  function submitText() {
    const t = text.trim();
    if (!t || busy) return;
    setText('');
    onSend(t, { via: 'text' });
  }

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

  const micComposer = (
    <MicAnswerComposer
      language={sttLanguage}
      expectLang={sttLanguage?.toLowerCase().startsWith('pt') ? 'pt' : 'any'}
      sttPrompt={sttPrompt}
      disabled={micDisabled}
      onTranscript={(t) => onSend(t.trim(), { via: 'voice' })}
      onCantSpeak={() => {
        onRevealFlush?.();
        setMode('text');
      }}
      onPreferType={() => {
        onRevealFlush?.();
        setMode('text');
      }}
      onBeforeRecord={bargeInBeforeRecord}
      onListeningChange={onListeningChange}
      variant="circle"
      hideCantSpeak
      micButtonRef={micBtnRef}
    />
  );

  if (layout === 'voice' && mode === 'voice') {
    return (
      <div className="border-t border-[var(--ft-border)] bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 shadow-[var(--ft-shadow-dock)]">
        {hintButton}
        <div className="relative flex items-center justify-center gap-6 py-1">
          <div className="w-11" aria-hidden />
          <div className="relative min-w-[4rem]">{micComposer}</div>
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
          {micComposer}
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
