'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { ChatLine, ChatSpan } from '@/lib/v2/chat/parsePtSpans';
import { parsePtLine } from '@/lib/v2/chat/parsePtSpans';
import {
  CHAT_TASK_CARD_DELAY_MS,
  chatLinePaceDelayMs,
  prefersReducedMotion,
} from '@/components/v2/convo/paceDelay';
import { fetchChatTtsBlob, playChatTts } from './fetchChatTts';

export type ChatRepeatCardData = {
  target_tl: string;
  changes: Array<{ from: string; to: string }>;
  attempts?: number;
};

export type ChatLeaveChipData = {
  id: 'continue_lesson' | 'pause_lesson';
  label: string;
};

export type ChatBlockCompleteData = {
  stage: number;
  filler_eg: string;
};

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
}: Props) {
  const [visibleCount, setVisibleCount] = useState(0);
  const [showTyping, setShowTyping] = useState(false);
  const [showCard, setShowCard] = useState(false);
  const [stageShown, setStageShown] = useState(!blockComplete);
  const [fillerShown, setFillerShown] = useState(!blockComplete);
  const pacingRef = useRef(false);
  const cardReadyFired = useRef(false);
  const played = useRef(new Set<string>());
  const audioQueue = useRef(Promise.resolve());

  const flush = useCallback(() => {
    setVisibleCount(lines.length);
    setShowTyping(false);
    setStageShown(true);
    setFillerShown(true);
    setShowCard(true);
    pacingRef.current = false;
  }, [lines.length]);

  useEffect(() => {
    if (flushSignal > 0) flush();
  }, [flushSignal, flush]);

  // Reset when this bubble's content identity changes (new assistant turn).
  const linesKey = lines.map((l) => l.text).join('\n');
  const resetKey = `${blockComplete?.stage ?? ''}:${linesKey.slice(0, 80)}`;
  const prevReset = useRef(resetKey);
  useEffect(() => {
    if (prevReset.current === resetKey) return;
    prevReset.current = resetKey;
    setVisibleCount(0);
    setShowTyping(false);
    setShowCard(false);
    setStageShown(!blockComplete);
    setFillerShown(!blockComplete);
    cardReadyFired.current = false;
    played.current = new Set();
    pacingRef.current = false;
  }, [resetKey, blockComplete]);

  const playLine = useCallback(
    (line: ChatLine) => {
      if (!autoPlay) return Promise.resolve();
      const key = `${line.kind}:${line.text}`;
      if (played.current.has(key)) return Promise.resolve();
      played.current.add(key);
      const run = audioQueue.current.then(() => playLineAudio(line));
      audioQueue.current = run.catch(() => undefined);
      return audioQueue.current;
    },
    [autoPlay],
  );

  // Block-complete: stage card + success blip, then filler, then lines.
  useEffect(() => {
    if (!blockComplete || stageShown) return;
    setStageShown(true);
    void playStageSound();
    const t = setTimeout(() => setFillerShown(true), prefersReducedMotion() ? 0 : 400);
    return () => clearTimeout(t);
  }, [blockComplete, stageShown]);

  // Reveal first line immediately when it arrives.
  useEffect(() => {
    if (!fillerShown) return;
    if (lines.length === 0) return;
    if (visibleCount > 0) return;
    setVisibleCount(1);
    void playLine(lines[0]!);
  }, [lines, visibleCount, fillerShown, playLine]);

  // While streaming, show typing if more lines are buffered beyond the first.
  useEffect(() => {
    if (!fillerShown) return;
    if (streaming) {
      setShowTyping(lines.length > visibleCount && visibleCount > 0);
    }
  }, [streaming, lines.length, visibleCount, fillerShown]);

  // Pace remaining lines once the stream ends (single run; don't restart on each reveal).
  useEffect(() => {
    if (!fillerShown) return;
    if (streaming) return;
    if (pacingRef.current) return;
    if (lines.length <= 1) {
      setShowTyping(false);
      if (lines.length === 1 && visibleCount < 1) setVisibleCount(1);
      return;
    }

    let cancelled = false;
    pacingRef.current = true;

    void (async () => {
      // Ensure line 1 is visible before pacing the rest.
      setVisibleCount((c) => {
        if (c < 1 && lines.length > 0) {
          void playLine(lines[0]!);
          return 1;
        }
        return c;
      });

      for (let i = 1; i < lines.length; i++) {
        if (cancelled) return;
        const line = lines[i]!;
        setShowTyping(true);
        if (autoPlay) {
          await audioQueue.current.catch(() => undefined);
        } else {
          await sleep(chatLinePaceDelayMs(line.text.length));
        }
        if (cancelled) return;
        setShowTyping(false);
        setVisibleCount(i + 1);
        void playLine(line);
        if (autoPlay) {
          await sleep(Math.min(400, chatLinePaceDelayMs(line.text.length)));
        }
      }
      pacingRef.current = false;
    })();

    return () => {
      cancelled = true;
    };
    // Intentionally omit visibleCount — one shot when streaming flips false.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streaming, fillerShown, linesKey, autoPlay, playLine]);

  // Task / repeat card +500 ms after final line.
  useEffect(() => {
    if (streaming) return;
    if (!fillerShown) return;
    if (visibleCount < lines.length) return;
    if (!task && !repeat) {
      setShowCard(true);
      return;
    }
    if (showCard) return;
    const t = setTimeout(() => {
      setShowCard(true);
    }, prefersReducedMotion() ? 0 : CHAT_TASK_CARD_DELAY_MS);
    return () => clearTimeout(t);
  }, [streaming, visibleCount, lines.length, task, repeat, showCard, fillerShown]);

  useEffect(() => {
    if (!showCard) return;
    if (cardReadyFired.current) return;
    if (!task && !repeat) return;
    cardReadyFired.current = true;
    onCardReady?.();
  }, [showCard, task, repeat, onCardReady]);

  const visibleLines = lines.slice(0, visibleCount);
  const waitingMore =
    showTyping || (Boolean(streaming) && visibleCount === 0 && lines.length === 0);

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
          <div className="mt-2 flex flex-wrap gap-2" dir="rtl">
            {leaveChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onLeaveChip?.(chip.id);
                }}
                className="rounded-full border border-[var(--ft-border)] bg-[var(--ft-mist,#eef5f1)] px-3 py-1.5 font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-ink)]"
              >
                {chip.label}
              </button>
            ))}
          </div>
        ) : null}

        {streaming && !showTyping ? (
          <span className="inline-block h-3 w-1 animate-pulse bg-[var(--ft-sage)]" />
        ) : null}
      </div>
    </div>
  );
}

function StageCompleteCard({ stage }: { stage: number }) {
  return (
    <div
      dir="rtl"
      className="flex items-center gap-2 rounded-xl border border-[var(--ft-sage)]/40 bg-[var(--ft-mist,#eef5f1)] px-3 py-2"
    >
      <span aria-hidden>✅</span>
      <p className="font-[family-name:var(--font-ft-ar)] text-[13px] font-semibold text-[var(--ft-ink)]">
        خلصت المرحلة {stage}
      </p>
    </div>
  );
}

function sleep(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}

function playStageSound() {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = 880;
    g.gain.value = 0.04;
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
    o.stop(ctx.currentTime + 0.2);
    window.setTimeout(() => void ctx.close(), 250);
  } catch {
    /* ignore */
  }
}

function TaskCard({ task }: { task: string }) {
  const line = parsePtLine(task);
  return (
    <div
      dir="rtl"
      className="mt-1 w-full rounded-xl border border-[var(--ft-sage)]/35 bg-[var(--ft-mist,#eef5f1)] px-3 py-2.5"
    >
      <p className="mb-1 font-[family-name:var(--font-ft-ar)] text-[12px] font-semibold text-[var(--ft-sage)]">
        🎯 جرّب
      </p>
      <p className="font-[family-name:var(--font-ft-ar)] text-[14px] leading-snug text-[var(--ft-ink)]">
        {renderSpans(line.spans)}
      </p>
    </div>
  );
}

function HighlightedTarget({
  corrected,
  changes,
}: {
  corrected: string;
  changes: Array<{ from: string; to: string }>;
}) {
  if (changes.length === 0) {
    return (
      <span dir="ltr" lang="pt" className="font-[family-name:var(--font-ft-pt)]">
        {corrected}
      </span>
    );
  }
  let remaining = corrected;
  const nodes: ReactNode[] = [];
  changes.forEach((c, i) => {
    if (!c.to) return;
    const idx = remaining.indexOf(c.to);
    if (idx < 0) return;
    if (idx > 0) nodes.push(remaining.slice(0, idx));
    nodes.push(
      <strong
        key={`r-${i}`}
        className="font-semibold text-[var(--ft-sage-dark)] underline decoration-[var(--ft-sage)] decoration-2 underline-offset-2"
      >
        {c.to}
      </strong>,
    );
    remaining = remaining.slice(idx + c.to.length);
  });
  if (remaining) nodes.push(remaining);
  return (
    <span dir="ltr" lang="pt" className="font-[family-name:var(--font-ft-pt)]">
      {nodes}
    </span>
  );
}

function RepeatCard({ repeat }: { repeat: ChatRepeatCardData }) {
  return (
    <div className="mt-1 w-full rounded-xl border border-[var(--ft-sage)]/35 bg-[var(--ft-mist,#eef5f1)] px-3 py-2.5">
      <p
        dir="rtl"
        className="mb-1 font-[family-name:var(--font-ft-ar)] text-[12px] font-semibold text-[var(--ft-sage)]"
      >
        قولها تاني
      </p>
      <p className="text-[15px] leading-snug text-[var(--ft-ink)]">
        <HighlightedTarget
          corrected={repeat.target_tl}
          changes={repeat.changes}
        />
      </p>
      <button
        type="button"
        className="mt-1.5 font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-sage)] underline"
        onClick={() => void playChatTts(repeat.target_tl, 'tl')}
      >
        اسمع
      </button>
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
