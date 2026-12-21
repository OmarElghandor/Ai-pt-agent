'use client';

import {
  ChatCorrectionCard,
  type ChatCorrectionData,
} from '@/components/v2/chat/ChatCorrectionCard';
import { SessionRichText } from './SessionRichText';

export type SessionUiMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  correction?: ChatCorrectionData | null;
  streaming?: boolean;
};

export function SessionMessages({
  messages,
  nourLabel,
  streamingLabel,
}: {
  messages: SessionUiMessage[];
  nourLabel: string;
  streamingLabel: string;
}) {
  const latestCorrectionId = [...messages]
    .reverse()
    .find((message) => message.role === 'user' && message.correction)?.id;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-3">
      {messages.map((message) =>
        message.role === 'user' ? (
          <div
            key={message.id}
            className="flex max-w-[85%] flex-col items-end gap-0 self-end"
          >
            <div className="rounded-[20px] rounded-se-md bg-v2-primary px-3.5 py-2.5 text-white">
              <SessionRichText text={message.text} onDark />
            </div>
            {message.correction && message.id === latestCorrectionId ? (
              <ChatCorrectionCard data={message.correction} day={1} />
            ) : null}
          </div>
        ) : (
          <div
            key={message.id}
            className="flex w-[90%] flex-col items-start gap-1 self-start"
          >
            <p className="px-1 font-[family-name:var(--font-v2-arabic)] text-[12px] text-v2-ink-muted">
              {nourLabel}
            </p>
            <div className="w-full rounded-[20px] rounded-ss-md bg-v2-card px-3.5 py-2.5 shadow-[var(--shadow-v2-soft)]">
              {message.text.trim() ? (
                <SessionRichText text={message.text} />
              ) : message.streaming ? (
                <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
                  {streamingLabel}
                </p>
              ) : null}
            </div>
          </div>
        ),
      )}
    </div>
  );
}
