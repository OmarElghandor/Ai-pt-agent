'use client';

import { useRouter } from 'next/navigation';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Item } from '@/lib/v2/content/items';
import type { LessonPack, Question } from '@/lib/v2/content/lesson';
import type { Page } from '@/lib/v2/content/page';
import type { StoryDoc } from '@/lib/v2/content/story';
import { buildFindImageRounds } from '@/lib/v2/findImage/buildRounds';
import {
  buildLessonChatTurns,
  completeTurn,
  pageHrefForStep,
  pickTemplate,
  readNourMute,
  readSkipWaits,
  remainingChips,
  resumeRecapEg,
  resumeToTurnIndex,
  shouldShowDayQuestionProgress,
  shouldShowReactMiss,
  shouldShowReactOk,
  startCursor,
  turnToResume,
  visibleWindow,
  writeNourMute,
  writePlayMode,
  type LessonChatTurn,
  type ReplyChip,
} from '@/lib/v2/lessonChat';
import type { VocabFlowSlide } from '@/lib/v2/vocabFlow';
import { markChatResume, markPageDone } from '@/components/v2/player/session';
import { playTeacherLine } from '@/components/v2/player/speech';
import { StoryPlayer } from '@/components/v2/player/StoryPlayer';
import { VocabFlowPlayer } from '@/components/v2/player/VocabFlowPlayer';
import { SectionsPage } from '@/components/v2/player/SectionsPage';
import { FindImageStep } from '@/components/v2/player/FindImageStep';
import { LessonChatHeader } from './LessonChatHeader';
import {
  LearnerChipBubble,
  NourBubbleGroup,
  ReplyChips,
  TypingIndicator,
} from './LessonChatBubbles';
import { CollapsedItemRow, EndSummaryCard } from './LessonChatCards';
import { ChatCardFrame } from './ChatCardFrame';
import { ChatDownArrow } from './ChatDownArrow';
import { ChatDayQuestion } from './ChatDayQuestion';

function typingDelayMs(text: string, skip: boolean): number {
  if (skip) return 0;
  const words = text.trim().split(/\s+/).length;
  return Math.min(1200, Math.max(400, 300 + words * 80));
}

function needsAnswerGate(kind: string): boolean {
  return kind === 'micro_check' || kind === 'day_question';
}

/** Brief feedback pause before next turn (matches review chat). */
const CORRECT_ADVANCE_MS = 1000;

const SHELL_WIDTH = 390;

/** Fixed 390 shell — scale below 390vw so internals never reflow. */
function LessonChatFrame({
  children,
  fab,
}: {
  children: ReactNode;
  fab?: ReactNode;
}) {
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const update = () => {
      const w = window.innerWidth;
      setScale(w < SHELL_WIDTH ? w / SHELL_WIDTH : 1);
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return (
    <div
      className="flex h-[100dvh] w-full items-start justify-center overflow-hidden bg-v2-panel"
      data-lesson-chat-frame
    >
      <div
        className="relative flex h-[100dvh] w-[390px] min-w-[390px] max-w-[390px] shrink-0 flex-col overflow-hidden bg-v2-paper shadow-sm"
        style={
          scale < 1
            ? {
                transform: `scale(${scale})`,
                transformOrigin: 'top center',
              }
            : undefined
        }
      >
        {children}
        {fab}
      </div>
    </div>
  );
}

export function LessonChatSession({
  day,
  pack,
  story,
  chatScript,
  initialResume,
  tomorrowEg,
  learnerName,
}: {
  day: number;
  pack: LessonPack;
  story: StoryDoc | null;
  chatScript?: LessonPack extends { chat_script?: infer C } ? C : never;
  initialResume?: {
    step_id: string;
    item_index?: number;
    turn_index?: number;
  } | null;
  tomorrowEg?: string;
  learnerName?: string | null;
}) {
  const router = useRouter();
  const [muted, setMuted] = useState(false);
  const [skipWaits, setSkipWaits] = useState(false);
  const [typing, setTyping] = useState(false);
  const [revealReady, setRevealReady] = useState(true);
  const [whyOpen, setWhyOpen] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredQ, setAnsweredQ] = useState(0);
  const [extraReactions, setExtraReactions] = useState<string[]>([]);
  const [answerUnlocked, setAnswerUnlocked] = useState(false);
  const [contentUnlocked, setContentUnlocked] = useState(false);
  const [patternExamplesOpen, setPatternExamplesOpen] = useState(false);
  /** Chip ids already tapped per turn index (§4.3–4.4). */
  const [usedChipsByTurn, setUsedChipsByTurn] = useState<
    Record<number, ReplyChip[]>
  >({});
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const currentTurnRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const doneSteps = useRef<Set<string>>(new Set());
  const typingTimer = useRef<number | null>(null);
  const advanceTimerRef = useRef<number | null>(null);

  const storyLines = useMemo(
    () =>
      (story?.lines ?? []).map((l, index) => ({
        index,
        speaker: l.speaker,
        tl: l.tl,
        ids: l.ids ?? undefined,
        ar: l.ar ?? undefined,
      })),
    [story],
  );

  const { turns, steps } = useMemo(
    () =>
      buildLessonChatTurns({
        pack,
        chatScript: (chatScript as never) ?? (pack as { chat_script?: never }).chat_script,
        storyLines,
        cast: story?.cast?.map((c) => ({ id: c.id, name: c.name })) ?? [],
        day,
        tomorrowEg,
        seed: day,
      }),
    [pack, chatScript, storyLines, story, day, tomorrowEg],
  );

  const startIndex = useMemo(
    () => resumeToTurnIndex(turns, initialResume ?? null),
    [turns, initialResume],
  );

  const [cursor, setCursor] = useState(() => startCursor(startIndex));
  /** Don't rebuild turns before the resume point (§11 / C1.3). */
  const [historyFloor, setHistoryFloor] = useState(() =>
    startIndex > 0 ? startIndex : 0,
  );
  const [showResumeGate, setShowResumeGate] = useState(
    () => startIndex > 0,
  );

  const itemsById = useMemo(() => {
    const m = new Map<string, Item>();
    for (const it of pack.items ?? []) m.set(it.id, it);
    return m;
  }, [pack.items]);

  const findRounds = useMemo(() => {
    try {
      return buildFindImageRounds(pack.items ?? []) ?? [];
    } catch {
      return [];
    }
  }, [pack.items]);

  const active = turns[cursor.activeIndex];
  const stepIndex = active
    ? Math.max(
        0,
        steps.findIndex((s) => s.id === active.stepId),
      )
    : 0;

  useEffect(() => {
    setMuted(readNourMute());
    setSkipWaits(readSkipWaits());
  }, []);

  useEffect(() => {
    setAnswerUnlocked(false);
    setContentUnlocked(false);
    setPatternExamplesOpen(false);
    setWhyOpen(false);
  }, [cursor.activeIndex]);

  // Typing + reveal for teacher lines on the active turn
  useEffect(() => {
    if (!active || showResumeGate) return;
    const lines = active.teacher.map((t) => t.text);
    if (!lines.length) {
      setTyping(false);
      setRevealReady(true);
      return;
    }
    let cancelled = false;
    setRevealReady(false);
    setTyping(true);
    const delay = typingDelayMs(lines.join(' '), skipWaits);
    if (typingTimer.current != null) window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => {
      if (cancelled) return;
      setTyping(false);
      setRevealReady(true);
      if (!muted) {
        const first = active.teacher[0];
        if (first) {
          void playTeacherLine({
            text: first.text,
            audioUrl: first.audio_url,
            signal: new AbortController().signal,
          });
        }
      }
    }, delay);
    return () => {
      cancelled = true;
      if (typingTimer.current != null) window.clearTimeout(typingTimer.current);
    };
  }, [active?.index, skipWaits, muted, showResumeGate]);

  /** Scroll the chat feed scroller so the current turn sits near the top third. */
  const scrollCurrentTurnIntoView = (behavior: ScrollBehavior = 'smooth') => {
    const scroller = scrollRef.current;
    const turn = currentTurnRef.current;
    if (!scroller || !turn) return;
    const top = Math.max(0, turn.offsetTop - scroller.clientHeight / 3);
    scroller.scrollTo({ top, behavior });
  };

  useEffect(() => {
    if (showResumeGate) return;
    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      scrollCurrentTurnIntoView('smooth');
    };
    // Double rAF: new turn DOM + reveal content need a paint before measure.
    const id = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(run);
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(id);
    };
  }, [cursor.activeIndex, revealReady, showResumeGate]);

  const persistResume = (turn: LessonChatTurn) => {
    markChatResume(day, turnToResume(turn));
  };

  const finishStepIfNeeded = (turn: LessonChatTurn) => {
    const next = turns[turn.index + 1];
    if (!next || next.stepId !== turn.stepId) {
      if (!doneSteps.current.has(turn.stepId)) {
        doneSteps.current.add(turn.stepId);
        markPageDone(day, turn.stepId, {
          turn_index: turn.index,
          item_index: turn.itemIndex,
        });
      }
    } else {
      persistResume(turn);
    }
  };

  const clearAdvanceTimer = () => {
    if (advanceTimerRef.current != null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  };

  const advance = () => {
    if (!active) return;
    clearAdvanceTimer();
    setWhyOpen(false);
    setExtraReactions([]);
    finishStepIfNeeded(active);
    setCursor((c) => completeTurn(turns, c));
  };

  const flushTyping = () => {
    if (typingTimer.current != null) {
      window.clearTimeout(typingTimer.current);
      typingTimer.current = null;
    }
    setTyping(false);
    setRevealReady(true);
  };

  const onArrow = () => {
    if (!active) return;
    if (typing || !revealReady) {
      flushTyping();
      return;
    }
    const kind = active.content.kind;
    if (needsAnswerGate(kind) && !answerUnlocked) return;
    if (
      (kind === 'story' || kind === 'story_test' || kind === 'find_image') &&
      !contentUnlocked
    ) {
      return;
    }
    advance();
  };

  // Drop pending auto-advance when the active turn changes.
  useEffect(() => {
    clearAdvanceTimer();
  }, [cursor.activeIndex]);

  const rememberChip = (chip: ReplyChip) => {
    if (!active) return;
    setUsedChipsByTurn((prev) => {
      const cur = prev[active.index] ?? [];
      if (cur.some((c) => c.id === chip.id)) return prev;
      return { ...prev, [active.index]: [...cur, chip] };
    });
  };

  const onChip = (chip: ReplyChip) => {
    if (!active) return;
    rememberChip(chip);
    if (chip.id === 'why') {
      setWhyOpen(true);
      return;
    }
    if (chip.id === 'another_example') {
      setPatternExamplesOpen(true);
      return;
    }
  };

  const onToggleMode = (mode: 'chat' | 'pages') => {
    writePlayMode(mode);
    if (mode === 'pages' && active) {
      router.push(pageHrefForStep(day, active.stepId));
    }
  };

  const visible = showResumeGate
    ? []
    : visibleWindow(turns, historyFloor, cursor.activeIndex);

  const lastItemTurn = [...turns.slice(0, cursor.activeIndex + 1)]
    .reverse()
    .find((t) => t.content.kind === 'item' || t.content.kind === 'phrase_in_use');

  const arrowDimmed = (() => {
    if (!active || showResumeGate) return true;
    if (typing || !revealReady) return false; // tap flushes
    const kind = active.content.kind;
    if (needsAnswerGate(kind) && !answerUnlocked) return true;
    if (
      (kind === 'story' || kind === 'story_test' || kind === 'find_image') &&
      !contentUnlocked
    ) {
      return true;
    }
    return false;
  })();

  const header = (
    <LessonChatHeader
      day={day}
      titleEg={pack.lesson.situation?.eg}
      stepTitle={active?.stepTitle ?? 'الدرس'}
      stepIndex={stepIndex}
      stepCount={steps.length}
      mode="chat"
      muted={muted}
      onToggleMode={onToggleMode}
      onToggleMute={() => {
        const next = !muted;
        setMuted(next);
        writeNourMute(next);
      }}
    />
  );

  if (showResumeGate && active) {
    const lastItem =
      lastItemTurn && typeof lastItemTurn.content.itemId === 'string'
        ? itemsById.get(lastItemTurn.content.itemId)
        : null;
    const resumeText = resumeRecapEg({
      itemTl: lastItem && 'tl' in lastItem ? String(lastItem.tl) : null,
      itemAr: lastItem && 'ar' in lastItem ? String(lastItem.ar) : null,
      fallback: pickTemplate('resume', new Set(), day),
    });
    return (
      <LessonChatFrame>
        {header}
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-6 pb-8">
          <p className="self-center rounded-full bg-v2-card px-3 py-1 font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
            رجعت للدرس · من مكان ما وقفت
          </p>
          <NourBubbleGroup lines={[resumeText]} showAvatar />
          {lastItem ? <ResumeItemCard item={lastItem} /> : null}
          <ReplyChips
            chips={[
              { id: 'continue', label: 'كمّل الدرس' },
              { id: 'ok', label: 'اسمع القصة من الأول' },
            ]}
            onPick={(chip) => {
              if (chip.id === 'ok') {
                setCursor(startCursor(0));
                setHistoryFloor(0);
              }
              // «كمّل» keeps cursor at resume index; floor already = startIndex
              setShowResumeGate(false);
            }}
          />
        </div>
      </LessonChatFrame>
    );
  }

  return (
    <LessonChatFrame
      fab={
        active && !showResumeGate ? (
          <ChatDownArrow dimmed={arrowDimmed} onClick={onArrow} />
        ) : null
      }
    >
      {header}

      <div
        ref={scrollRef}
        className="flex min-h-0 min-w-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 pt-3 pb-28"
      >
        {visible.map((turn) => {
          const isCurrent = turn.index === cursor.activeIndex;
          const age = cursor.activeIndex - turn.index;
          const itemId =
            typeof turn.content.itemId === 'string'
              ? turn.content.itemId
              : null;
          const item = itemId ? itemsById.get(itemId) : null;
          const collapsed =
            !isCurrent &&
            age >= 2 &&
            (turn.content.kind === 'item' ||
              turn.content.kind === 'phrase_in_use') &&
            item &&
            !expandedIds.has(item.id);

          return (
            <div
              key={turn.index}
              ref={isCurrent ? currentTurnRef : undefined}
              className="flex flex-col gap-3"
              data-turn-index={turn.index}
              data-turn-kind={turn.content.kind}
            >
              {isCurrent && typing ? <TypingIndicator /> : null}
              {(!isCurrent || revealReady) && turn.teacher.length ? (
                <NourBubbleGroup
                  lines={turn.teacher.map((t) => t.text)}
                  showAvatar
                />
              ) : null}

              {collapsed && item ? (
                <CollapsedItemRow
                  item={item}
                  onExpand={() =>
                    setExpandedIds((s) => new Set(s).add(item.id))
                  }
                />
              ) : (
                <TurnContent
                  turn={turn}
                  pack={pack}
                  story={story}
                  findRounds={findRounds}
                  day={day}
                  isCurrent={isCurrent && revealReady}
                  tomorrowEg={tomorrowEg}
                  learnerName={learnerName}
                  patternExamplesOpen={patternExamplesOpen}
                  onStoryDone={() => setContentUnlocked(true)}
                  onCheckAnswered={(ok) => {
                    setAnswerUnlocked(true);
                    if (ok) {
                      const n = correctCount;
                      setCorrectCount(n + 1);
                      if (shouldShowReactOk(n)) {
                        const line =
                          pickTemplate('react_ok', new Set(), n) ?? 'بالظبط.';
                        setExtraReactions([line]);
                      }
                    } else if (shouldShowReactMiss(0)) {
                      const line =
                        pickTemplate('react_miss', new Set(), 0) ??
                        'قريبة! بص تاني.';
                      setExtraReactions([line]);
                    }
                  }}
                  onFindDone={() => setContentUnlocked(true)}
                  onQuestionAnswered={(ok) => {
                    setAnswerUnlocked(true);
                    const next = answeredQ + 1;
                    setAnsweredQ(next);
                    if (shouldShowDayQuestionProgress(next)) {
                      const left =
                        (Number(turn.content.total) || 1) - next;
                      setExtraReactions([`ماشي كويس، فاضل ${left}.`]);
                    }
                    if (ok) {
                      clearAdvanceTimer();
                      advanceTimerRef.current = window.setTimeout(() => {
                        advanceTimerRef.current = null;
                        advance();
                      }, CORRECT_ADVANCE_MS);
                    }
                  }}
                />
              )}

              {(usedChipsByTurn[turn.index] ?? []).map((chip) => (
                <LearnerChipBubble
                  key={`${turn.index}-${chip.id}`}
                  text={chip.label}
                />
              ))}

              {isCurrent && whyOpen && turn.why ? (
                <NourBubbleGroup lines={[turn.why]} showAvatar />
              ) : null}

              {isCurrent && extraReactions.length ? (
                <NourBubbleGroup lines={extraReactions} showAvatar />
              ) : null}

              {isCurrent &&
              revealReady &&
              turn.chips.length > 0 &&
              turn.content.kind !== 'micro_check' &&
              turn.content.kind !== 'find_image' &&
              turn.content.kind !== 'day_question' &&
              turn.content.kind !== 'story' &&
              turn.content.kind !== 'story_test' ? (
                <ReplyChips
                  chips={remainingChips(
                    whyOpen
                      ? turn.chips.filter((c) => c.id !== 'why')
                      : turn.chips,
                    (usedChipsByTurn[turn.index] ?? []).map((c) => c.id),
                  )}
                  onPick={onChip}
                />
              ) : null}
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>
    </LessonChatFrame>
  );
}

function TurnContent({
  turn,
  pack,
  story,
  findRounds,
  day,
  isCurrent,
  tomorrowEg,
  learnerName,
  patternExamplesOpen,
  onStoryDone,
  onCheckAnswered,
  onFindDone,
  onQuestionAnswered,
}: {
  turn: LessonChatTurn;
  pack: LessonPack;
  story: StoryDoc | null;
  findRounds: NonNullable<ReturnType<typeof buildFindImageRounds>>;
  day: number;
  isCurrent: boolean;
  tomorrowEg?: string;
  learnerName?: string | null;
  patternExamplesOpen: boolean;
  onStoryDone: () => void;
  onCheckAnswered: (ok: boolean) => void;
  onFindDone: () => void;
  onQuestionAnswered: (ok: boolean) => void;
}) {
  const kind = turn.content.kind;
  void isCurrent;

  if (kind === 'story' || kind === 'story_test') {
    const pageId = String(turn.content.pageId ?? 'story');
    const page = pack.pages.find((p) => p.id === pageId) as Page | undefined;
    if (!page) {
      return (
        <ChatCardFrame className="p-4">
          <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
            القصة مش جاهزة لسه
          </p>
          <button
            type="button"
            onClick={onStoryDone}
            className="mt-3 w-full rounded-full bg-v2-primary py-2 font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-white"
          >
            كمّل
          </button>
        </ChatCardFrame>
      );
    }
    return (
      <ChatCardFrame>
        <StoryPlayer
          day={day}
          page={page}
          items={pack.items ?? []}
          story={story}
          situationEg={pack.lesson.situation?.eg}
          embedded
          testMode={kind === 'story_test'}
          onDone={onStoryDone}
        />
      </ChatCardFrame>
    );
  }

  if (
    kind === 'item' ||
    kind === 'phrase_in_use' ||
    kind === 'micro_check' ||
    kind === 'tip' ||
    kind === 'breather'
  ) {
    const vocabPage = pack.pages.find(
      (p) => p.preset === 'vocab_flow',
    ) as Page | undefined;
    const slide = turn.content.slide as VocabFlowSlide | undefined;
    if (!slide || !vocabPage) return null;
    return (
      <ChatCardFrame>
        <VocabFlowPlayer
          day={day}
          page={vocabPage}
          items={pack.items ?? []}
          story={story}
          mode="singleSlide"
          forcedSlide={slide}
          embedded
          onCheckAnswered={
            kind === 'micro_check' ? onCheckAnswered : undefined
          }
        />
      </ChatCardFrame>
    );
  }

  if (kind === 'pattern') {
    const pageId = String(turn.content.pageId);
    const page = pack.pages.find((p) => p.id === pageId) as Page | undefined;
    if (!page) return null;
    return (
      <ChatCardFrame>
        <SectionsPage
          day={day}
          page={page}
          items={pack.items ?? []}
          questions={pack.questions ?? []}
          forms={{}}
          embedded
          forceExamplesOpen={patternExamplesOpen}
        />
      </ChatCardFrame>
    );
  }

  if (kind === 'find_image') {
    return (
      <ChatCardFrame>
        <FindImageStep
          day={day}
          rounds={findRounds}
          situationEg={pack.lesson.situation?.eg}
          embedded
          onDone={onFindDone}
        />
      </ChatCardFrame>
    );
  }

  if (kind === 'day_question') {
    const qid = String(turn.content.questionId);
    const q = (pack.questions ?? []).find((x) => x.id === qid) as
      | Question
      | undefined;
    if (!q) {
      return (
        <ChatCardFrame className="p-4">
          <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
            السؤال مش موجود
          </p>
          <button
            type="button"
            className="mt-2 text-sm text-v2-primary"
            onClick={() => onQuestionAnswered(false)}
          >
            كمّل
          </button>
        </ChatCardFrame>
      );
    }
    return (
      <ChatDayQuestion
        day={day}
        question={q}
        items={pack.items ?? []}
        index={Number(turn.content.questionIndex) || 0}
        total={Number(turn.content.total) || 1}
        onAnswered={onQuestionAnswered}
      />
    );
  }

  if (kind === 'end_summary') {
    const words = (pack.items ?? [])
      .filter(
        (i): i is Item & { type: 'word' | 'phrase' | 'set' } =>
          i.type === 'word' || i.type === 'phrase' || i.type === 'set',
      )
      .slice(0, 8)
      .map((i) => ({
        tl: i.tl,
        url: (i as { image?: { url?: string } }).image?.url,
      }));
    return (
      <EndSummaryCard
        day={day}
        words={words}
        tomorrowEg={tomorrowEg}
        learnerName={learnerName}
      />
    );
  }

  return null;
}

function ResumeItemCard({ item }: { item: Item }) {
  const tl = 'tl' in item ? String(item.tl) : '';
  const ar = 'ar' in item ? String(item.ar) : '';
  return (
    <div className="space-y-2 rounded-[28px] border border-v2-rule bg-white p-4 shadow-[0_8px_24px_rgba(6,31,28,0.06)]">
      <p
        dir="ltr"
        className="font-[family-name:var(--font-v2-display)] text-xl font-semibold text-v2-ink"
      >
        {tl}
      </p>
      {ar ? (
        <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
          {ar}
        </p>
      ) : null}
    </div>
  );
}
