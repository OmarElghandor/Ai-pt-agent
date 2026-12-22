'use client';

import { useState, type RefObject } from 'react';
import { AudioButton } from '@/components/v2/AudioButton';
import {
  ChatCorrectionCard,
  type ChatCorrectionData,
} from '@/components/v2/chat/ChatCorrectionCard';
import { RichText } from '@/components/v2/RichText';
import { SessionRichText, sessionHasEgyptian } from './SessionRichText';
import {
  sessionPtTextForAudio,
  sessionTranslationFor,
} from './sessionDisplayHelpers';

export type SessionUiMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  translation_ar?: string | null;
  correction?: ChatCorrectionData | null;
  streaming?: boolean;
};

export function SessionMessages({
  messages,
  nourLabel,
  streamingLabel,
  showTranslationLabel,
  hideTranslationLabel,
  listenLabel = 'استمع',
  bottomRef,
}: {
  messages: SessionUiMessage[];
  nourLabel: string;
  streamingLabel: string;
  showTranslationLabel: string;
  hideTranslationLabel: string;
  listenLabel?: string;
  bottomRef?: RefObject<HTMLDivElement | null>;
}) {
  const [openById, setOpenById] = useState<Record<string, boolean>>({});
  const latestCorrectionId = [...messages]
    .reverse()
    .find((message) => message.role === 'user' && message.correction)?.id;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-3">
      {messages.map((message) => {
        if (message.role === 'user') {
          return (
            <div
              key={message.id}
              className="flex w-fit min-w-[7.5rem] max-w-[85%] shrink-0 flex-col items-end gap-0 self-end"
            >
              <div className="w-max min-w-[7.5rem] max-w-full rounded-[20px] rounded-se-md bg-[var(--ft-sage)] px-3.5 py-2.5 text-[var(--ft-on-sage)] shadow-[var(--ft-shadow-soft)]">
                <div
                  dir="auto"
                  className="text-start font-[family-name:var(--font-ft-pt)] text-[15px] font-semibold leading-snug"
                >
                  <SessionRichText text={message.text} onDark />
                </div>
              </div>
              {message.correction && message.id === latestCorrectionId ? (
                <ChatCorrectionCard data={message.correction} day={1} />
              ) : null}
            </div>
          );
        }

        const translation = sessionTranslationFor(message);
        const canToggle = Boolean(translation) || sessionHasEgyptian(message.text);
        const isOpen = Boolean(openById[message.id]);
        const ptAudio = sessionPtTextForAudio(message.text);

        return (
          <div
            key={message.id}
            className="flex w-full max-w-[92%] flex-col items-start gap-1.5 self-start"
          >
            <div className="relative w-full rounded-[20px] rounded-ss-md bg-[var(--ft-surface)] px-3.5 py-3 shadow-[var(--ft-shadow-soft)] ring-1 ring-[var(--ft-border)]">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--ft-moss)] font-[family-name:var(--font-ft-ui)] text-[13px] font-semibold text-white ring-2 ring-[var(--ft-moss)]/40"
                  >
                    {nourLabel.slice(0, 1).toUpperCase()}
                  </span>
                  <div>
                    <p className="font-[family-name:var(--font-ft-ui)] text-[12px] font-semibold text-[var(--ft-ink)]">
                      {nourLabel}
                    </p>
                    {message.streaming ? (
                      <p className="font-[family-name:var(--font-ft-ar)] text-[10px] text-[var(--ft-text-secondary)]">
                        {streamingLabel}
                      </p>
                    ) : null}
                  </div>
                </div>
                {message.streaming ? (
                  <div
                    className="flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--ft-mist)_30%,transparent)] px-2.5 py-1"
                    aria-hidden
                  >
                    {[0, 1, 2, 3, 4].map((i) => (
                      <span
                        key={i}
                        className="ft-wave-bar h-3"
                        style={{
                          animationDelay: `${i * 0.12}s`,
                          height: `${10 + (i % 3) * 4}px`,
                          background:
                            i % 2 === 0 ? 'var(--ft-sage)' : 'var(--ft-moss)',
                        }}
                      />
                    ))}
                  </div>
                ) : null}
              </div>

              {message.text.trim() ? (
                <div
                  dir="ltr"
                  lang="pt"
                  className="text-start font-[family-name:var(--font-ft-pt)] text-[16px] font-semibold leading-snug tracking-tight text-[var(--ft-ink)]"
                >
                  <SessionRichText text={message.text} hideEg />
                  {message.streaming ? (
                    <span className="ms-0.5 inline-block h-3 w-1 animate-pulse rounded-sm bg-[var(--ft-sage)] align-middle" />
                  ) : null}
                </div>
              ) : message.streaming ? (
                <p
                  className="font-[family-name:var(--font-ft-ui)] text-[18px] tracking-widest text-[var(--ft-text-secondary)]"
                  aria-label={streamingLabel}
                >
                  …
                </p>
              ) : null}

              {isOpen && translation ? (
                <div
                  dir="rtl"
                  className="mt-2 border-t border-[var(--ft-border)] pt-2 text-start font-[family-name:var(--font-ft-ar)] text-[13px] leading-snug text-[var(--ft-ink)]"
                >
                  <RichText segments={[{ text: translation, lang: 'eg' }]} />
                </div>
              ) : null}

              {!message.streaming && message.text.trim() ? (
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  {ptAudio ? (
                    <AudioButton
                      text={ptAudio}
                      lang="pt"
                      size="chip"
                      label={listenLabel}
                    />
                  ) : (
                    <span />
                  )}
                  {canToggle ? (
                    <button
                      type="button"
                      onClick={() =>
                        setOpenById((prev) => ({
                          ...prev,
                          [message.id]: !prev[message.id],
                        }))
                      }
                      aria-label={
                        isOpen ? hideTranslationLabel : showTranslationLabel
                      }
                      title={
                        isOpen ? hideTranslationLabel : showTranslationLabel
                      }
                      aria-pressed={isOpen}
                      className={[
                        'inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--ft-sage)] hover:bg-[color-mix(in_srgb,var(--ft-mist)_40%,transparent)]',
                        isOpen ? 'bg-[var(--ft-mist)]' : '',
                      ].join(' ')}
                    >
                      <span className="material-symbols-rounded text-[20px]">
                        translate
                      </span>
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              ) : null}
            </div>
          </div>
        );
      })}
      {bottomRef ? <div ref={bottomRef} /> : null}
    </div>
  );
}
