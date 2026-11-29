'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ChatLine, ChatSpan } from '@/lib/v2/chat/parsePtSpans';
import { fetchChatTtsBlob, playChatTts } from './fetchChatTts';

type Props = {
  lines: ChatLine[];
  streaming?: boolean;
  /** Auto-play finished lines as they arrive (first audio early). */
  autoPlay?: boolean;
  onTapTranslate?: (tl: string) => void;
  translations?: Record<string, string>;
};

export function ChatBubble({
  lines,
  streaming,
  autoPlay,
  onTapTranslate,
  translations,
}: Props) {
  const played = useRef(new Set<string>());
  const queue = useRef(Promise.resolve());

  useEffect(() => {
    if (!autoPlay) return;
    for (const line of lines) {
      const key = `${line.kind}:${line.text}`;
      if (!line.text.trim() || played.current.has(key)) continue;
      played.current.add(key);
      queue.current = queue.current
        .then(() => playLineAudio(line))
        .catch(() => undefined);
    }
  }, [lines, autoPlay]);

  return (
    <div className="flex max-w-[90%] flex-col items-start gap-1.5 self-start">
      <p className="px-1 font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]">
        Nour
      </p>
      <div className="w-full space-y-2 rounded-[20px] rounded-ss-md bg-white px-3.5 py-2.5 shadow-[var(--ft-shadow-soft)] ring-1 ring-[var(--ft-border)]">
        {lines.length === 0 && streaming ? (
          <p className="text-[var(--ft-text-secondary)]">…</p>
        ) : null}
        {lines.map((line, i) =>
          line.kind === 'pt' ? (
            <PtLine
              key={`pt-${i}-${line.text.slice(0, 24)}`}
              line={line}
              meaning={translations?.[line.text]}
              onTapTranslate={onTapTranslate}
            />
          ) : (
            <TeacherNote
              key={`eg-${i}-${line.text.slice(0, 24)}`}
              line={line}
              onTapTranslate={onTapTranslate}
              translations={translations}
            />
          ),
        )}
        {streaming ? (
          <span className="inline-block h-3 w-1 animate-pulse bg-[var(--ft-sage)]" />
        ) : null}
      </div>
    </div>
  );
}

async function playLineAudio(line: ChatLine): Promise<void> {
  for (const span of line.spans) {
    const t = span.text.trim();
    if (!t) continue;
    if (span.kind === 'pt') {
      await playChatTts(t, 'tl');
    } else {
      await playChatTts(t, 'eg');
    }
  }
}

function PtSpanButton({
  text,
  onTapTranslate,
  meaning,
}: {
  text: string;
  onTapTranslate?: (tl: string) => void;
  meaning?: string;
}) {
  return (
    <span className="inline">
      <button
        type="button"
        dir="ltr"
        lang="pt"
        onClick={() => onTapTranslate?.(text)}
        className="font-semibold text-[var(--ft-ink)] underline decoration-[var(--ft-sage)]/40 underline-offset-2"
        style={{ unicodeBidi: 'isolate' }}
      >
        {text}
      </button>
      {meaning ? (
        <span
          dir="rtl"
          className="ms-1 font-[family-name:var(--font-ft-ar)] text-[12px] font-normal text-[var(--ft-text-secondary)]"
        >
          ({meaning})
        </span>
      ) : null}
    </span>
  );
}

function renderSpans(
  spans: ChatSpan[],
  onTapTranslate?: (tl: string) => void,
  translations?: Record<string, string>,
): ReactNode {
  return spans.map((span, i) => {
    if (span.kind === 'pt') {
      return (
        <PtSpanButton
          key={`s-${i}`}
          text={span.text}
          onTapTranslate={onTapTranslate}
          meaning={translations?.[span.text]}
        />
      );
    }
    return <span key={`s-${i}`}>{span.text}</span>;
  });
}

function PtLine({
  line,
  meaning,
  onTapTranslate,
}: {
  line: ChatLine;
  meaning?: string;
  onTapTranslate?: (tl: string) => void;
}) {
  const playText = line.spans
    .filter((s) => s.kind === 'pt')
    .map((s) => s.text)
    .join(' ')
    .trim() || line.text;

  return (
    <div className="flex items-start gap-2">
      <p
        dir="ltr"
        lang="pt"
        className="min-w-0 flex-1 font-[family-name:var(--font-ft-pt)] text-[15px] leading-snug text-[var(--ft-ink)]"
      >
        {line.text}
      </p>
      <button
        type="button"
        onClick={() => void playChatTts(playText, 'tl')}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ft-sage)] hover:bg-[var(--ft-mist)]"
        aria-label="سمع"
      >
        <span className="material-symbols-rounded text-[18px]">volume_up</span>
      </button>
      <button
        type="button"
        onClick={() => onTapTranslate?.(line.text)}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ft-sage)] hover:bg-[var(--ft-mist)]"
        aria-label="معناها؟"
      >
        <span className="material-symbols-rounded text-[18px]">translate</span>
      </button>
      {meaning ? (
        <p
          dir="rtl"
          className="basis-full font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-text-secondary)]"
        >
          {meaning}
        </p>
      ) : null}
    </div>
  );
}

function TeacherNote({
  line,
  onTapTranslate,
  translations,
}: {
  line: ChatLine;
  onTapTranslate?: (tl: string) => void;
  translations?: Record<string, string>;
}) {
  const [ready, setReady] = useState(false);
  const egOnly = line.spans
    .filter((s) => s.kind === 'eg')
    .map((s) => s.text)
    .join('')
    .trim();

  useEffect(() => {
    let cancelled = false;
    const sample = egOnly || line.text;
    void fetchChatTtsBlob(sample, 'eg').then((blob) => {
      if (!cancelled && blob) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [egOnly, line.text]);

  return (
    <div
      dir="rtl"
      className="flex items-start gap-2 rounded-xl border border-[var(--color-v2-note-border,#d5deda)] bg-[var(--color-v2-note,#d8f2ee)]/90 px-2.5 py-2"
    >
      <p className="min-w-0 flex-1 font-[family-name:var(--font-ft-ar)] text-[13px] leading-snug text-[var(--ft-ink)]">
        {renderSpans(line.spans, onTapTranslate, translations)}
      </p>
      <button
        type="button"
        onClick={() => void playLineAudio(line)}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/70 text-[var(--ft-sage)]"
        aria-label="سمع الملاحظة"
        disabled={!ready && false}
      >
        <span className="material-symbols-rounded text-[18px]">volume_up</span>
      </button>
    </div>
  );
}
