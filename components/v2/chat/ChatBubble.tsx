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
import {
  playChatLineAudio,
  playChatTts,
  type PlayingSegment,
} from './ttsPlayback';
import { useChatTurnReveal } from './useChatTurnReveal';

const PLAYING_SPAN =
  'rounded-sm bg-[var(--color-v2-attention,#f5e6c8)]/70 ring-1 ring-[var(--color-v2-attention,#e8c96a)]/50';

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
  onToggleMeaning?: (tl: string, context?: string) => void;
  translations?: Record<string, string>;
  /** Which PT keys currently show their Arabic meaning. */
  openMeanings?: Record<string, boolean>;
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
  onToggleMeaning,
  translations,
  openMeanings,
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
    playingSegment,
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
          onToggleMeaning={onToggleMeaning}
          translations={translations}
          openMeanings={openMeanings}
          playingSegment={playingSegment}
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

function visibleMeaning(
  tl: string,
  translations?: Record<string, string>,
  openMeanings?: Record<string, boolean>,
): string | undefined {
  if (!openMeanings?.[tl]) return undefined;
  return translations?.[tl];
}

function GroupShell({
  group,
  chrome,
  onToggleMeaning,
  translations,
  openMeanings,
  playingSegment,
}: {
  group: ChatBubbleGroup;
  chrome: string;
  onToggleMeaning?: (tl: string, context?: string) => void;
  translations?: Record<string, string>;
  openMeanings?: Record<string, boolean>;
  playingSegment: PlayingSegment;
}) {
  if (group.kind === 'build') {
    return (
      <div className={chrome}>
        <BuildList
          lines={group.lines}
          startIndex={group.startIndex}
          onToggleMeaning={onToggleMeaning}
          translations={translations}
          openMeanings={openMeanings}
          playingSegment={playingSegment}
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
          lineIndex={group.startIndex}
          meaning={visibleMeaning(line.text, translations, openMeanings)}
          meaningOpen={Boolean(openMeanings?.[line.text])}
          onToggleMeaning={onToggleMeaning}
          playingSegment={playingSegment}
        />
      </div>
    );
  }
  if (group.kind === 'pt') {
    return (
      <div className={chrome}>
        <PtBlock
          lines={group.lines}
          startIndex={group.startIndex}
          onToggleMeaning={onToggleMeaning}
          translations={translations}
          openMeanings={openMeanings}
          playingSegment={playingSegment}
        />
      </div>
    );
  }
  return (
    <div className="w-full">
      <NoteBlock
        lines={group.lines}
        startIndex={group.startIndex}
        onToggleMeaning={onToggleMeaning}
        translations={translations}
        openMeanings={openMeanings}
        playingSegment={playingSegment}
      />
    </div>
  );
}

function PtSpanButton({
  text,
  context,
  onToggleMeaning,
  meaning,
  playing,
}: {
  text: string;
  context?: string;
  onToggleMeaning?: (tl: string, context?: string) => void;
  meaning?: string;
  playing?: boolean;
}) {
  return (
    <span className="inline">
      <button
        type="button"
        dir="ltr"
        lang="pt"
        onClick={(e) => {
          e.stopPropagation();
          onToggleMeaning?.(text, context ?? text);
        }}
        className={[
          'font-semibold text-[var(--ft-ink)] underline decoration-[var(--ft-sage)]/40 underline-offset-2',
          playing ? PLAYING_SPAN : '',
        ].join(' ')}
        style={{ unicodeBidi: 'isolate' }}
        aria-label={meaning ? 'اخفِ المعنى' : 'أظهر المعنى'}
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
  onToggleMeaning?: (tl: string, context?: string) => void,
  translations?: Record<string, string>,
  openMeanings?: Record<string, boolean>,
  lineContext?: string,
  playingSpanIndex?: number | null,
): ReactNode {
  return spans.map((span, i) => {
    const playing = playingSpanIndex === i;
    if (span.kind === 'pt') {
      return (
        <PtSpanButton
          key={`s-${i}`}
          text={span.text}
          context={lineContext}
          onToggleMeaning={onToggleMeaning}
          meaning={visibleMeaning(span.text, translations, openMeanings)}
          playing={playing}
        />
      );
    }
    return (
      <span
        key={`s-${i}`}
        className={playing ? PLAYING_SPAN : undefined}
      >
        {span.text}
      </span>
    );
  });
}

function BuildList({
  lines,
  startIndex,
  onToggleMeaning,
  translations,
  openMeanings,
  playingSegment,
}: {
  lines: ChatLine[];
  startIndex: number;
  onToggleMeaning?: (tl: string, context?: string) => void;
  translations?: Record<string, string>;
  openMeanings?: Record<string, boolean>;
  playingSegment: PlayingSegment;
}) {
  return (
    <div dir="rtl" className="flex w-full flex-col gap-1.5">
      {lines.map((line, i) => {
        const lineIndex = startIndex + i;
        const isHeader = i === 0 && /^هنبني الجملة كده:?\s*$/u.test(line.text.trim());
        const lineContext =
          line.spans
            .filter((s) => s.kind === 'pt')
            .map((s) => s.text)
            .join(' ')
            .trim() || line.text;
        const playingSpan =
          playingSegment?.lineIndex === lineIndex
            ? playingSegment.spanIndex
            : null;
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
                  onToggleMeaning,
                  translations,
                  openMeanings,
                  lineContext,
                  playingSpan,
                )}
          </p>
        );
      })}
    </div>
  );
}

function SentenceLine({
  line,
  lineIndex,
  meaning,
  meaningOpen,
  onToggleMeaning,
  playingSegment,
}: {
  line: ChatLine;
  lineIndex: number;
  meaning?: string;
  meaningOpen?: boolean;
  onToggleMeaning?: (tl: string, context?: string) => void;
  playingSegment: PlayingSegment;
}) {
  const playText =
    line.spans
      .filter((s) => s.kind === 'pt')
      .map((s) => s.text)
      .join(' ')
      .trim() || line.text;
  const playing = playingSegment?.lineIndex === lineIndex;

  return (
    <div className="flex w-full flex-col gap-1.5">
      <div className="flex w-full items-start gap-2">
        <p
          dir="ltr"
          lang="pt"
          className={[
            'min-w-0 flex-1 font-[family-name:var(--font-ft-pt)] text-[17px] font-medium leading-snug text-[var(--ft-ink)]',
            playing ? PLAYING_SPAN : '',
          ].join(' ')}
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
            onToggleMeaning?.(line.text, line.text);
          }}
          className={[
            'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ft-sage)] hover:bg-[var(--ft-mist)]',
            meaningOpen ? 'bg-[var(--ft-mist)]' : '',
          ].join(' ')}
          aria-label={meaningOpen ? 'اخفِ المعنى' : 'أظهر المعنى'}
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
  startIndex,
  onToggleMeaning,
  translations,
  openMeanings,
  playingSegment,
}: {
  lines: ChatLine[];
  startIndex: number;
  onToggleMeaning?: (tl: string, context?: string) => void;
  translations?: Record<string, string>;
  openMeanings?: Record<string, boolean>;
  playingSegment: PlayingSegment;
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
          const lineIndex = startIndex + i;
          const meaning = visibleMeaning(line.text, translations, openMeanings);
          const meaningOpen = Boolean(openMeanings?.[line.text]);
          const playing = playingSegment?.lineIndex === lineIndex;
          return (
            <div
              key={`pt-${i}-${line.text.slice(0, 24)}`}
              className="flex w-full items-start gap-1"
            >
              <button
                type="button"
                className="min-w-0 flex-1 text-start"
                onClick={(e) => {
                  e.stopPropagation();
                  void playChatLineAudio(line);
                }}
              >
                <p
                  dir="ltr"
                  lang="pt"
                  className={[
                    'font-[family-name:var(--font-ft-pt)] text-[15px] leading-snug text-[var(--ft-ink)]',
                    playing ? PLAYING_SPAN : '',
                  ].join(' ')}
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
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleMeaning?.(line.text, line.text);
                }}
                className={[
                  'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ft-sage)] hover:bg-[var(--ft-mist)]',
                  meaningOpen ? 'bg-[var(--ft-mist)]' : '',
                ].join(' ')}
                aria-label={meaningOpen ? 'اخفِ المعنى' : 'أظهر المعنى'}
              >
                <span className="material-symbols-rounded text-[18px]">
                  translate
                </span>
              </button>
            </div>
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
  startIndex,
  onToggleMeaning,
  translations,
  openMeanings,
  playingSegment,
}: {
  lines: ChatLine[];
  startIndex: number;
  onToggleMeaning?: (tl: string, context?: string) => void;
  translations?: Record<string, string>;
  openMeanings?: Record<string, boolean>;
  playingSegment: PlayingSegment;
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
          const lineIndex = startIndex + i;
          const lineContext =
            line.spans
              .filter((s) => s.kind === 'pt')
              .map((s) => s.text)
              .join(' ')
              .trim() || line.text;
          const playingSpan =
            playingSegment?.lineIndex === lineIndex
              ? playingSegment.spanIndex
              : null;
          return (
            <p
              key={`n-${i}-${line.text.slice(0, 20)}`}
              className="font-[family-name:var(--font-ft-ar)] text-[13px] leading-snug text-[var(--ft-ink)]"
            >
              {renderSpans(
                line.spans,
                onToggleMeaning,
                translations,
                openMeanings,
                lineContext,
                playingSpan,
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
