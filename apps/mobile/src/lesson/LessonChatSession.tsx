import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  buildFindImageRounds,
  completeTurn,
  pageHrefForStep,
  pickTemplate,
  remainingChips,
  resumeRecapEg,
  resumeToTurnIndex,
  shouldShowDayQuestionProgress,
  shouldShowReactMiss,
  shouldShowReactOk,
  startCursor,
  tokens,
  turnToResume,
  visibleWindow,
  type LessonChatCursor,
  type LessonChatTurn,
  type LessonChatTurnDto,
  type LessonFormView,
  type LessonPlayResponse,
} from '@a-z-talkie/shared';
import { nativeLearnerHref } from '../home/href';
import { LessonChatHeader } from './LessonChatHeader';
import {
  LearnerChipBubble,
  NourBubbleGroup,
  ReplyChips,
  TypingIndicator,
} from './LessonChatBubbles';
import {
  CollapsedItemRow,
  ResumeItemCard,
} from './LessonChatCards';
import { ChatDownArrow } from './ChatDownArrow';
import { TurnContent } from './TurnContent';
import { asPack, itemById, itemAr, itemTl, type LessonItem } from './pack';
import {
  markChatResume,
  markLessonFinished,
  markStepDone,
} from './progress';
import { readNourMute, writeNourMute, writePlayMode } from './prefs';
import { playLessonLine, stopLessonAudio } from './audio';

function typingDelayMs(text: string): number {
  const words = text.trim().split(/\s+/).length;
  return Math.min(1200, Math.max(400, 300 + words * 80));
}

function needsAnswerGate(kind: string): boolean {
  return kind === 'micro_check' || kind === 'day_question';
}

function needsContentGate(kind: string): boolean {
  return kind === 'story' || kind === 'story_test' || kind === 'find_image';
}

const CORRECT_ADVANCE_MS = 1000;

export function LessonChatSession({
  payload,
}: {
  payload: LessonPlayResponse;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const day = payload.day;
  const targetLang = payload.target_lang;
  const pack = asPack(payload.pack);
  const turns = (payload.turns ?? []) as LessonChatTurnDto[];
  const chatSteps = payload.chat_steps ?? [];
  const forms = (payload.forms ?? {}) as Record<string, LessonFormView>;

  const startIndex = useMemo(
    () => resumeToTurnIndex(turns as LessonChatTurn[], payload.resume),
    [turns, payload.resume],
  );

  const [muted, setMuted] = useState(false);
  const [cursor, setCursor] = useState<LessonChatCursor>(() =>
    startCursor(startIndex),
  );
  const [historyFloor, setHistoryFloor] = useState(() =>
    startIndex > 0 ? startIndex : 0,
  );
  const [showResumeGate, setShowResumeGate] = useState(() => startIndex > 0);
  const [answerUnlocked, setAnswerUnlocked] = useState(false);
  const [contentUnlocked, setContentUnlocked] = useState(false);
  const [whyOpen, setWhyOpen] = useState(false);
  const [patternExamplesOpen, setPatternExamplesOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [revealReady, setRevealReady] = useState(true);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [usedChips, setUsedChips] = useState<Record<number, string[]>>({});
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredQ, setAnsweredQ] = useState(0);
  const [extraReactions, setExtraReactions] = useState<string[]>([]);
  const doneSteps = useRef(new Set<string>());
  const scrollRef = useRef<{
    scrollTo: (opts: { y: number; animated?: boolean }) => void;
    scrollToEnd: (opts?: { animated?: boolean }) => void;
  } | null>(null);
  const currentTurnY = useRef(0);
  const viewportH = useRef(0);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const findRounds = useMemo(() => {
    try {
      return buildFindImageRounds(pack.items) ?? [];
    } catch {
      return [];
    }
  }, [pack.items]);

  useEffect(() => {
    void readNourMute().then(setMuted);
  }, []);

  const active = turns[cursor.activeIndex] ?? null;
  const visible = showResumeGate
    ? []
    : visibleWindow(turns as LessonChatTurn[], historyFloor, cursor.activeIndex);

  const persistResume = useCallback(
    (turn: LessonChatTurnDto) => {
      markChatResume(day, turnToResume(turn as LessonChatTurn), targetLang);
    },
    [day, targetLang],
  );

  const finishStepIfNeeded = useCallback(
    (turn: LessonChatTurnDto) => {
      const next = turns[turn.index + 1];
      if (!next || next.stepId !== turn.stepId) {
        if (!doneSteps.current.has(turn.stepId)) {
          doneSteps.current.add(turn.stepId);
          const resume = turnToResume(turn as LessonChatTurn);
          markStepDone(
            day,
            turn.stepId,
            { item_index: resume.item_index, turn_index: resume.turn_index },
            targetLang,
          );
        }
      } else {
        persistResume(turn);
      }
    },
    [day, persistResume, targetLang, turns],
  );

  const clearAdvanceTimer = () => {
    if (advanceTimer.current) {
      clearTimeout(advanceTimer.current);
      advanceTimer.current = null;
    }
  };

  const advance = useCallback(() => {
    if (!active) return;
    clearAdvanceTimer();
    setWhyOpen(false);
    setExtraReactions([]);
    finishStepIfNeeded(active);
    const next = completeTurn(turns as LessonChatTurn[], cursor);
    setCursor(next);
    if (next.completed) markLessonFinished(day, targetLang);
  }, [active, cursor, day, finishStepIfNeeded, targetLang, turns]);

  const flushTyping = () => {
    if (typingTimer.current) {
      clearTimeout(typingTimer.current);
      typingTimer.current = null;
    }
    setTyping(false);
    setRevealReady(true);
  };

  useEffect(() => {
    if (!active || showResumeGate) return;
    setAnswerUnlocked(false);
    setContentUnlocked(!needsContentGate(active.content.kind));
    setWhyOpen(false);
    setPatternExamplesOpen(false);
    setExtraReactions([]);
    persistResume(active);
    const lines = active.teacher.map((b) => b.text);
    if (!lines.length) {
      setTyping(false);
      setRevealReady(true);
      return;
    }
    setRevealReady(false);
    setTyping(true);
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      setTyping(false);
      setRevealReady(true);
      if (!muted) {
        const first = active.teacher[0];
        if (first) {
          void playLessonLine({
            text: first.text,
            lang: 'ar',
            audioUrl: first.audio_url,
          });
        }
      }
    }, typingDelayMs(lines.join(' ')));
    requestAnimationFrame(() => {
      const top = Math.max(0, currentTurnY.current - viewportH.current / 3);
      scrollRef.current?.scrollTo({ y: top, animated: true });
    });
    return () => {
      if (typingTimer.current) clearTimeout(typingTimer.current);
      stopLessonAudio();
    };
  }, [active?.index, muted, showResumeGate]);

  useEffect(() => () => clearAdvanceTimer(), [cursor.activeIndex]);

  useEffect(() => {
    if (!revealReady || showResumeGate) return;
    const id = requestAnimationFrame(() => {
      const top = Math.max(0, currentTurnY.current - viewportH.current / 3);
      scrollRef.current?.scrollTo({ y: top, animated: true });
    });
    return () => cancelAnimationFrame(id);
  }, [revealReady, cursor.activeIndex, showResumeGate]);

  const arrowDimmed = (() => {
    if (!active || showResumeGate) return true;
    if (typing || !revealReady) return false;
    const kind = active.content.kind;
    if (needsAnswerGate(kind) && !answerUnlocked) return true;
    if (needsContentGate(kind) && !contentUnlocked) return true;
    return false;
  })();

  function onArrow() {
    if (!active) return;
    if (typing || !revealReady) {
      flushTyping();
      return;
    }
    if (arrowDimmed) return;
    advance();
  }

  const lastItemTurn = [...turns.slice(0, cursor.activeIndex + 1)]
    .reverse()
    .find(
      (turn) =>
        turn.content.kind === 'item' || turn.content.kind === 'phrase_in_use',
    );
  const lastItem =
    lastItemTurn && typeof lastItemTurn.content.itemId === 'string'
      ? itemById(pack.items, lastItemTurn.content.itemId)
      : null;

  const stepIndex = Math.max(
    0,
    chatSteps.findIndex((s) => s.id === active?.stepId),
  );

  const header = (
    <LessonChatHeader
      day={day}
      stepIndex={stepIndex}
      stepCount={chatSteps.length}
      muted={muted}
      onBack={() =>
        router.replace({ pathname: '/day/[day]', params: { day: String(day) } })
      }
      onMap={() =>
        router.push({ pathname: '/day/[day]', params: { day: String(day) } })
      }
      onTogglePages={() => {
        void writePlayMode('pages');
        const href = pageHrefForStep(day, active?.stepId ?? chatSteps[0]?.id ?? 'story');
        const native = nativeLearnerHref(href);
        if (native) router.push(native);
      }}
      onToggleMute={() => {
        const next = !muted;
        setMuted(next);
        void writeNourMute(next);
        if (next) stopLessonAudio();
      }}
    />
  );

  if (!turns.length) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: tokens.paper,
          padding: 24,
        }}
      >
        <Text style={{ fontSize: 16, color: tokens.ink }}>{t('lesson.loadError')}</Text>
      </View>
    );
  }

  if (showResumeGate && active) {
    const resumeText = resumeRecapEg({
      itemTl: lastItem ? itemTl(lastItem) : null,
      itemAr: lastItem ? itemAr(lastItem) : null,
      fallback: pickTemplate('resume', new Set(), day),
    });
    return (
      <View style={{ flex: 1, backgroundColor: tokens.paper }}>
        {header}
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}>
          <Text
            style={{
              alignSelf: 'center',
              borderRadius: 999,
              backgroundColor: tokens.card,
              paddingHorizontal: 12,
              paddingVertical: 4,
              fontSize: 12,
              color: tokens.inkMuted,
            }}
          >
            {t('lesson.resumeTitle')}
          </Text>
          <NourBubbleGroup lines={[resumeText]} />
          {lastItem ? <ResumeItemCard item={lastItem} /> : null}
          <ReplyChips
            chips={[
              { id: 'continue', label: t('lesson.resumeContinue') },
              { id: 'ok', label: t('lesson.resumeRestart') },
            ]}
            onPick={(chip) => {
              if (chip.id === 'ok') {
                setCursor(startCursor(0));
                setHistoryFloor(0);
              }
              setShowResumeGate(false);
            }}
          />
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: tokens.paper }}>
      {header}
      <ScrollView
        ref={scrollRef as never}
        style={{ flex: 1 }}
        onLayout={(e) => {
          viewportH.current = e.nativeEvent.layout.height;
        }}
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 240 }}
      >
        {(visible as LessonChatTurnDto[]).map((turn) => {
          const isCurrent = turn.index === cursor.activeIndex;
          const age = cursor.activeIndex - turn.index;
          const itemId =
            typeof turn.content.itemId === 'string' ? turn.content.itemId : null;
          const item = itemId ? itemById(pack.items, itemId) : null;
          const collapsed =
            !isCurrent &&
            age >= 2 &&
            (turn.content.kind === 'item' ||
              turn.content.kind === 'phrase_in_use') &&
            item &&
            !expandedIds.has(item.id);
          const chips = remainingChips(
            turn.chips,
            usedChips[turn.index] ?? [],
          );
          return (
            <View
              key={turn.index}
              style={{ gap: 12 }}
              onLayout={(e) => {
                if (!isCurrent) return;
                currentTurnY.current = e.nativeEvent.layout.y;
                const top = Math.max(
                  0,
                  currentTurnY.current - viewportH.current / 3,
                );
                scrollRef.current?.scrollTo({ y: top, animated: true });
              }}
            >
              {isCurrent && typing ? <TypingIndicator /> : null}
              {(!isCurrent || revealReady) && turn.teacher.length ? (
                <NourBubbleGroup lines={turn.teacher.map((b) => b.text)} />
              ) : null}
              {collapsed && item ? (
                <CollapsedItemRow
                  item={item as LessonItem}
                  targetLang={targetLang}
                  onExpand={() =>
                    setExpandedIds((s) => new Set(s).add(item.id))
                  }
                />
              ) : (!isCurrent || revealReady) ? (
                <TurnContent
                  turn={turn}
                  pack={payload.pack}
                  story={payload.story}
                  findRounds={findRounds}
                  forms={forms}
                  day={day}
                  targetLang={targetLang}
                  isCurrent={isCurrent && revealReady}
                  muted={muted}
                  learnerName={payload.learner_name}
                  patternExamplesOpen={patternExamplesOpen}
                  onStoryDone={() => setContentUnlocked(true)}
                  onCheckAnswered={(ok) => {
                    setAnswerUnlocked(true);
                    if (ok) {
                      const n = correctCount;
                      setCorrectCount(n + 1);
                      if (shouldShowReactOk(n)) {
                        setExtraReactions([
                          pickTemplate('react_ok', new Set(), n) ?? t('lesson.correct'),
                        ]);
                      }
                    } else if (shouldShowReactMiss(0)) {
                      setExtraReactions([
                        pickTemplate('react_miss', new Set(), 0) ?? t('lesson.tryAgain'),
                      ]);
                    }
                  }}
                  onFindDone={() => setContentUnlocked(true)}
                  onQuestionAnswered={(ok) => {
                    setAnswerUnlocked(true);
                    const next = answeredQ + 1;
                    setAnsweredQ(next);
                    if (shouldShowDayQuestionProgress(next)) {
                      const left = (Number(turn.content.total) || 1) - next;
                      setExtraReactions([
                        t('lesson.questionProgress', { left }),
                      ]);
                    }
                    if (ok) {
                      clearAdvanceTimer();
                      advanceTimer.current = setTimeout(() => {
                        advanceTimer.current = null;
                        advance();
                      }, CORRECT_ADVANCE_MS);
                    }
                  }}
                />
              ) : null}
              {(usedChips[turn.index] ?? []).map((id) => {
                const chip = turn.chips.find((c) => c.id === id);
                return chip ? (
                  <LearnerChipBubble key={`${turn.index}-${id}`} text={chip.label} />
                ) : null;
              })}
              {isCurrent && whyOpen && turn.why ? (
                <NourBubbleGroup lines={[turn.why]} />
              ) : null}
              {isCurrent && extraReactions.length ? (
                <NourBubbleGroup lines={extraReactions} />
              ) : null}
              {isCurrent &&
              revealReady &&
              chips.length > 0 &&
              turn.content.kind !== 'micro_check' &&
              turn.content.kind !== 'find_image' &&
              turn.content.kind !== 'day_question' &&
              turn.content.kind !== 'story' &&
              turn.content.kind !== 'story_test' ? (
                <ReplyChips
                  chips={chips.filter((c) => (whyOpen ? c.id !== 'why' : true))}
                  onPick={(chip) => {
                    setUsedChips((prev) => ({
                      ...prev,
                      [turn.index]: [...(prev[turn.index] ?? []), chip.id],
                    }));
                    if (chip.id === 'why') setWhyOpen(true);
                    if (chip.id === 'another_example') setPatternExamplesOpen(true);
                  }}
                />
              ) : null}
            </View>
          );
        })}
      </ScrollView>
      {active && !showResumeGate && !cursor.completed ? (
        <ChatDownArrow
          dimmed={arrowDimmed}
          onPress={onArrow}
          label={t('lesson.advance')}
        />
      ) : null}
    </View>
  );
}
