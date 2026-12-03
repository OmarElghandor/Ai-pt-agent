'use client';

import { useEffect, useState, type ReactNode } from 'react';
import {
  visibleBubbleGroups,
  type ChatBubbleGroup,
} from '@/lib/v2/chat/groupBubbles';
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

  const groups = visibleBubbleGroups(lines, visibleLines.length);

  const bubbleChrome =
    'w-full rounded-[20px] rounded-ss-md bg-white px-3.5 py-2.5 shadow-[var(--ft-shadow-soft)] ring-1 ring-[var(--ft-border)]';

  return (
    <div
      className="flex w-[90%] flex-col items-start gap-1.5 self-start"
      onClick={() => flush()}
    >
      <p className="px-1 font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]">
        Nour
      </p>

      {stageShown && blockComplete ? (
        <div className={bubbleChrome}>
          <StageCompleteCard stage={blockComplete.stage} />
        </div>
      ) : null}
      {fillerShown && blockComplete ? (
        <div className={bubbleChrome}>
          <p
            dir="rtl"
            className="font-[family-name:var(--font-ft-ar)] text-[14px] leading-snug text-[var(--ft-ink)]"
          >
            {blockComplete.filler_eg}
          </p>
        </div>
      ) : null}

      {visibleLines.length === 0 && waitingMore ? (
        <p
          dir="rtl"
          className="px-1 font-[family-name:var(--font-ft-ar)] text-[var(--ft-text-secondary)]"
        >
          بتكتب…
        </p>
      ) : null}

      {groups.map((group, gi) => (
        <GroupShell
          key={`g-${group.kind}-${group.startIndex}-${gi}`}
          group={group}
          chrome={bubbleChrome}
          onTapTranslate={onTapTranslate}
          translations={translations}
        />
      ))}

      {showTyping && visibleLines.length > 0 ? (
        <p
          dir="rtl"
          className="px-1 font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-text-secondary)]"
        >
          بتكتب…
        </p>
      ) : null}

      {showCard && repeat ? (
        <div className={bubbleChrome}>
          <RepeatCard repeat={repeat} />
        </div>
      ) : showCard && task ? (
        <div className={bubbleChrome}>
          <TaskCard task={task} />
        </div>
      ) : null}

      {leaveChips && leaveChips.length > 0 && !streaming && showCard ? (
        <LeaveChips chips={leaveChips} onLeaveChip={onLeaveChip} />
      ) : null}

      {streaming && !showTyping ? (
        <span className="inline-block h-3 w-1 animate-pulse bg-[var(--ft-sage)]" />
      ) : null}
    </div>
  );
}

function GroupShell({
  group,
  chrome,
  onTapTranslate,
  translations,
}: {
  group: ChatBubbleGroup;
  chrome: string;
  onTapTranslate?: (tl: string, context?: string) => void;
  translations?: Record<string, string>;
}) {
  if (group.kind === 'build') {
    return (
      <div className={chrome}>
        <BuildList
          lines={group.lines}
          onTapTranslate={onTapTranslate}
          translations={translations}
        />
      </div>
    );
  }
  if (group.kind === 'sentence') {
    const line = group.lines[0];
    if (!line) return null;
    return (
      <div className={chrome}>
        <SentenceLine
          line={line}
          meaning={translations?.[line.text]}
          onTapTranslate={onTapTranslate}
        />
      </div>
    );
  }
  if (group.kind === 'pt') {
    return (
      <div className={chrome}>
        <PtBlock
          lines={group.lines}
          onTapTranslate={onTapTranslate}
          translations={translations}
        />
      </div>
    );
  }
  return (
    <div className="w-full">
      <NoteBlock
        lines={group.lines}
        onTapTranslate={onTapTranslate}
        translations={translations}
      />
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
        onClick={(e) => {
          e.stopPropagation();
          onTapTranslate?.(text, context ?? text);
        }}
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

function BuildList({
  lines,
  onTapTranslate,
  translations,
}: {
  lines: ChatLine[];
  onTapTranslate?: (tl: string, context?: string) => void;
  translations?: Record<string, string>;
}) {
  return (
    <div dir="rtl" className="flex w-full flex-col gap-1.5">
      {lines.map((line, i) => {
        const isHeader = i === 0 && /^هنبني الجملة كده:?\s*$/u.test(line.text.trim());
        const lineContext =
          line.spans
            .filter((s) => s.kind === 'pt')
            .map((s) => s.text)
            .join(' ')
            .trim() || line.text;
        return (
          <p
            key={`b-${i}-${line.text.slice(0, 20)}`}
            className={[
              'font-[family-name:var(--font-ft-ar)] leading-snug text-[var(--ft-ink)]',
              isHeader ? 'text-[14px] font-medium' : 'text-[13px]',
            ].join(' ')}
          >
            {isHeader
              ? line.text
              : renderSpans(
                  line.spans,
                  onTapTranslate,
                  translations,
                  lineContext,
                )}
          </p>
        );
      })}
    </div>
  );
}

function SentenceLine({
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
          className="min-w-0 flex-1 font-[family-name:var(--font-ft-pt)] text-[17px] font-medium leading-snug text-[var(--ft-ink)]"
        >
          {line.text}
        </p>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void playChatTts(playText, 'tl');
          }}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ft-sage)] hover:bg-[var(--ft-mist)]"
          aria-label="سمع"
        >
          <span className="material-symbols-rounded text-[18px]">volume_up</span>
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onTapTranslate?.(line.text, line.text);
          }}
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

function PtBlock({
  lines,
  onTapTranslate,
  translations,
}: {
  lines: ChatLine[];
  onTapTranslate?: (tl: string, context?: string) => void;
  translations?: Record<string, string>;
}) {
  const playAll = async () => {
    for (const line of lines) {
      await playChatLineAudio(line);
    }
  };

  return (
    <div className="flex w-full items-start gap-2">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {lines.map((line, i) => {
          const meaning = translations?.[line.text];
          return (
            <button
              key={`pt-${i}-${line.text.slice(0, 24)}`}
              type="button"
              className="w-full text-start"
              onClick={(e) => {
                e.stopPropagation();
                onTapTranslate?.(line.text, line.text);
                void playChatLineAudio(line);
              }}
            >
              <p
                dir="ltr"
                lang="pt"
                className="font-[family-name:var(--font-ft-pt)] text-[15px] leading-snug text-[var(--ft-ink)]"
              >
                {line.text}
              </p>
              {meaning ? (
                <p
                  dir="rtl"
                  className="mt-0.5 font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-text-secondary)]"
                >
                  {meaning}
                </p>
              ) : null}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void playAll();
        }}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ft-sage)] hover:bg-[var(--ft-mist)]"
        aria-label="سمع"
      >
        <span className="material-symbols-rounded text-[18px]">volume_up</span>
      </button>
    </div>
  );
}

function NoteBlock({
  lines,
  onTapTranslate,
  translations,
}: {
  lines: ChatLine[];
  onTapTranslate?: (tl: string, context?: string) => void;
  translations?: Record<string, string>;
}) {
  const [ready, setReady] = useState(false);
  const sample =
    lines
      .flatMap((l) => l.spans.filter((s) => s.kind === 'eg').map((s) => s.text))
      .join('')
      .trim() || lines[0]?.text || '';

  useEffect(() => {
    let cancelled = false;
    void fetchChatTtsBlob(sample, 'eg').then((blob) => {
      if (!cancelled && blob) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [sample]);

  return (
    <div
      dir="rtl"
      className="flex items-start gap-2 rounded-xl border border-[var(--color-v2-note-border,#d5deda)] bg-[var(--color-v2-note,#d8f2ee)]/90 px-2.5 py-2"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {lines.map((line, i) => {
          const lineContext =
            line.spans
              .filter((s) => s.kind === 'pt')
              .map((s) => s.text)
              .join(' ')
              .trim() || line.text;
          return (
            <p
              key={`n-${i}-${line.text.slice(0, 20)}`}
              className="font-[family-name:var(--font-ft-ar)] text-[13px] leading-snug text-[var(--ft-ink)]"
            >
              {renderSpans(
                line.spans,
                onTapTranslate,
                translations,
                lineContext,
              )}
            </p>
          );
        })}
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void (async () => {
            for (const line of lines) {
              await playChatLineAudio(line);
            }
          })();
        }}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/70 text-[var(--ft-sage)]"
        aria-label="سمع الملاحظة"
        disabled={!ready && false}
      >
        <span className="material-symbols-rounded text-[18px]">volume_up</span>
      </button>
    </div>
  );
}
