'use client';

import { useEffect, useRef, useState } from 'react';
import { isolatePtInText } from '@/lib/v2/convo/ui/isolatePt';
import type { ChatSentence } from '@/lib/v2/chat/splitSentences';
import { fetchChatTtsBlob, playChatTts } from './fetchChatTts';

type Props = {
  sentences: ChatSentence[];
  streaming?: boolean;
  /** Auto-play finished sentences as they arrive (first audio early). */
  autoPlay?: boolean;
  onTapTranslate?: (tl: string) => void;
  translations?: Record<string, string>;
};

export function ChatBubble({
  sentences,
  streaming,
  autoPlay,
  onTapTranslate,
  translations,
}: Props) {
  const played = useRef(new Set<string>());
  const ptQueue = useRef(Promise.resolve());
  const egQueue = useRef(Promise.resolve());

  useEffect(() => {
    if (!autoPlay) return;
    for (const s of sentences) {
      const key = `${s.lang}:${s.text}`;
      if (played.current.has(key)) continue;
      played.current.add(key);
      const run = () => playChatTts(s.text, s.lang);
      if (s.lang === 'tl') {
        ptQueue.current = ptQueue.current.then(run).catch(() => undefined);
      } else {
        // Egyptian never blocks Portuguese.
        egQueue.current = egQueue.current.then(run).catch(() => undefined);
      }
    }
  }, [sentences, autoPlay]);

  return (
    <div className="flex max-w-[90%] flex-col items-start gap-1.5 self-start">
      <p className="px-1 font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]">
        Nour
      </p>
      <div className="w-full space-y-2 rounded-[20px] rounded-ss-md bg-white px-3.5 py-2.5 shadow-[var(--ft-shadow-soft)] ring-1 ring-[var(--ft-border)]">
        {sentences.length === 0 && streaming ? (
          <p className="text-[var(--ft-text-secondary)]">…</p>
        ) : null}
        {sentences.map((s, i) =>
          s.lang === 'eg' ? (
            <TeacherNote
              key={`eg-${i}-${s.text.slice(0, 12)}`}
              text={s.text}
            />
          ) : (
            <PtLine
              key={`tl-${i}-${s.text.slice(0, 12)}`}
              text={s.text}
              meaning={translations?.[s.text]}
              onTapTranslate={onTapTranslate}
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

function PtLine({
  text,
  meaning,
  onTapTranslate,
}: {
  text: string;
  meaning?: string;
  onTapTranslate?: (tl: string) => void;
}) {
  return (
    <div className="flex items-start gap-2">
      <p
        dir="ltr"
        lang="pt"
        className="min-w-0 flex-1 font-[family-name:var(--font-ft-pt)] text-[15px] leading-snug text-[var(--ft-ink)]"
      >
        {isolatePtInText(text)}
      </p>
      <button
        type="button"
        onClick={() => void playChatTts(text, 'tl')}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ft-sage)] hover:bg-[var(--ft-mist)]"
        aria-label="سمع"
      >
        <span className="material-symbols-rounded text-[18px]">volume_up</span>
      </button>
      <button
        type="button"
        onClick={() => onTapTranslate?.(text)}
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

function TeacherNote({ text }: { text: string }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void fetchChatTtsBlob(text, 'eg').then((blob) => {
      if (!cancelled && blob) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [text]);

  return (
    <div
      dir="rtl"
      className="flex items-start gap-2 rounded-xl border border-[var(--color-v2-note-border,#d5deda)] bg-[var(--color-v2-note,#d8f2ee)]/90 px-2.5 py-2"
    >
      <p className="min-w-0 flex-1 font-[family-name:var(--font-ft-ar)] text-[13px] leading-snug text-[var(--ft-ink)]">
        {isolatePtInText(text)}
      </p>
      <button
        type="button"
        onClick={() => void playChatTts(text, 'eg')}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/70 text-[var(--ft-sage)]"
        aria-label="سمع الملاحظة"
        disabled={!ready && false}
      >
        <span className="material-symbols-rounded text-[18px]">volume_up</span>
      </button>
    </div>
  );
}
