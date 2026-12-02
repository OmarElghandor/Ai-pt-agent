'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { ChatLine, ChatSpan } from '@/lib/v2/chat/parsePtSpans';
import { fetchChatTtsBlob } from './fetchChatTts';
import {
  LeaveChips,
  RepeatCard,
  StageCompleteCard,
  TaskCard,
  type ChatBlockCompleteData,
  type ChatLeaveChipData,
  type ChatRepeatCardData,
} from './chatCards';
import { playChatLineAudio, playChatTts } from './ttsPlayback';
import { useChatTurnReveal } from './useChatTurnReveal';

export type {
  ChatBlockCompleteData,
  ChatLeaveChipData,
  ChatRepeatCardData,
} from './chatCards';

type Props = {
  lines: ChatLine[];
  streaming?: boolean;
  /** Auto-play finished lines as they arrive (first audio early). */
  autoPlay?: boolean;
  /** Code-owned lesson task (Egyptian situation). */
  task?: string | null;
  /** «قولها تاني» after correct_form — replaces task card. */
  repeat?: ChatRepeatCardData | null;
  /** After a finished block — stage card + filler before lines. */
  blockComplete?: ChatBlockCompleteData | null;
  /** First outside-chat: «نكمل الدرس» / «ندردش عادي». */
  leaveChips?: ChatLeaveChipData[] | null;
  onLeaveChip?: (id: ChatLeaveChipData['id']) => void;
  onTapTranslate?: (tl: string, context?: string) => void;
  translations?: Record<string, string>;
  /** Called once task/repeat card is visible (mic focus). */
  onCardReady?: () => void;
  /** External flush (tap / type) — reveal everything left. */
  flushSignal?: number;
  /** When false, skip paced TTS (e.g. voice mode owns playback). */
  enabled?: boolean;
};

export function ChatBubble({
  lines,
  streaming,
  autoPlay,
  task,
  repeat,
  blockComplete,
  leaveChips,
  onLeaveChip,
  onTapTranslate,
  translations,
  onCardReady,
  flushSignal = 0,
  enabled = true,
}: Props) {
  const {
    showTyping,
    showCard,
    stageShown,
    fillerShown,
    visibleLines,
    waitingMore,
    flush,
  } = useChatTurnReveal({
    lines,
    streaming,
    autoPlay,
    task,
    repeat,
    blockComplete,
    flushSignal,
    onCardReady,
    enabled,
  });

  return (
    <div
      className="flex w-[90%] flex-col items-start gap-1.5 self-start"
      onClick={() => flush()}
    >
      <p className="px-1 font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]">
        Nour
      </p>
      <div className="w-full space-y-2 rounded-[20px] rounded-ss-md bg-white px-3.5 py-2.5 shadow-[var(--ft-shadow-soft)] ring-1 ring-[var(--ft-border)]">
        {stageShown && blockComplete ? (
          <StageCompleteCard stage={blockComplete.stage} />
        ) : null}
        {fillerShown && blockComplete ? (
          <p
            dir="rtl"
            className="font-[family-name:var(--font-ft-ar)] text-[14px] leading-snug text-[var(--ft-ink)]"
          >
            {blockComplete.filler_eg}
          </p>
        ) : null}

        {visibleLines.length === 0 && waitingMore ? (
          <p
            dir="rtl"
            className="font-[family-name:var(--font-ft-ar)] text-[var(--ft-text-secondary)]"
          >
            بتكتب…
          </p>
        ) : null}

        {visibleLines.map((line, i) =>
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

        {showTyping && visibleLines.length > 0 ? (
          <p
            dir="rtl"
            className="font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-text-secondary)]"
          >
            بتكتب…
          </p>
        ) : null}

        {showCard && repeat ? (
          <RepeatCard repeat={repeat} />
        ) : showCard && task ? (
          <TaskCard task={task} />
        ) : null}

        {leaveChips && leaveChips.length > 0 && !streaming && showCard ? (
          <LeaveChips chips={leaveChips} onLeaveChip={onLeaveChip} />
        ) : null}

        {streaming && !showTyping ? (
          <span className="inline-block h-3 w-1 animate-pulse bg-[var(--ft-sage)]" />
        ) : null}
      </div>
    </div>
  );
}

function PtSpanButton({
  text,
  context,
  onTapTranslate,
  meaning,
}: {
  text: string;
  context?: string;
  onTapTranslate?: (tl: string, context?: string) => void;
  meaning?: string;
}) {
  return (
    <span className="inline">
      <button
        type="button"
        dir="ltr"
        lang="pt"
        onClick={() => onTapTranslate?.(text, context ?? text)}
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
  onTapTranslate?: (tl: string, context?: string) => void,
  translations?: Record<string, string>,
  lineContext?: string,
): ReactNode {
  return spans.map((span, i) => {
    if (span.kind === 'pt') {
      return (
        <PtSpanButton
          key={`s-${i}`}
          text={span.text}
          context={lineContext}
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
  onTapTranslate?: (tl: string, context?: string) => void;
}) {
  const playText =
    line.spans
      .filter((s) => s.kind === 'pt')
      .map((s) => s.text)
      .join(' ')
      .trim() || line.text;

  return (
    <div className="flex w-full flex-col gap-1.5">
      <div className="flex w-full items-start gap-2">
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
          onClick={() => onTapTranslate?.(line.text, line.text)}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ft-sage)] hover:bg-[var(--ft-mist)]"
          aria-label="معناها؟"
        >
          <span className="material-symbols-rounded text-[18px]">translate</span>
        </button>
      </div>
      {meaning ? (
        <p
          dir="rtl"
          className="w-full font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-text-secondary)]"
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
  onTapTranslate?: (tl: string, context?: string) => void;
  translations?: Record<string, string>;
}) {
  const [ready, setReady] = useState(false);
  const egOnly = line.spans
    .filter((s) => s.kind === 'eg')
    .map((s) => s.text)
    .join('')
    .trim();
  const lineContext =
    line.spans
      .filter((s) => s.kind === 'pt')
      .map((s) => s.text)
      .join(' ')
      .trim() || line.text;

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
        {renderSpans(line.spans, onTapTranslate, translations, lineContext)}
      </p>
      <button
        type="button"
        onClick={() => void playChatLineAudio(line)}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/70 text-[var(--ft-sage)]"
        aria-label="سمع الملاحظة"
        disabled={!ready && false}
      >
        <span className="material-symbols-rounded text-[18px]">volume_up</span>
      </button>
    </div>
  );
}
