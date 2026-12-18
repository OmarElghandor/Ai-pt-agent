import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  tokens,
  completeTurn,
  remainingChips,
  resumeToTurnIndex,
  startCursor,
  turnToResume,
  visibleWindow,
  type LessonChatCursor,
  type LessonChatTurnDto,
  type LessonPlayResponse,
  type PlayMode,
} from '@a-z-talkie/shared';
import { PlaybackQueue } from '../audio/player';
import { TurnContent } from './TurnContent';
import { PagesMode } from './PagesMode';
import {
  markChatResume,
  markLessonFinished,
  markStepDone,
} from './progress';
import { readNourMute, readPlayMode, writeNourMute, writePlayMode } from './prefs';

function needsAnswerGate(kind: string): boolean {
  return kind === 'micro_check' || kind === 'day_question';
}

function needsContentGate(kind: string): boolean {
  return kind === 'story' || kind === 'story_test' || kind === 'find_image';
}

export function LessonChatSession({
  payload,
}: {
  payload: LessonPlayResponse;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const day = payload.day;
  const targetLang = payload.target_lang;
  const turns = (payload.turns ?? []) as LessonChatTurnDto[];
  const chatSteps = payload.chat_steps ?? [];

  const startIndex = useMemo(
    () => resumeToTurnIndex(turns as never, payload.resume),
    [turns, payload.resume],
  );

  const [mode, setMode] = useState<PlayMode>('chat');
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
  const [feedback, setFeedback] = useState<string | null>(null);
  const [usedChips, setUsedChips] = useState<Record<number, string[]>>({});
  const doneSteps = useRef(new Set<string>());
  const queueRef = useRef<PlaybackQueue | null>(null);
  const scrollRef = useRef<{ scrollToEnd: (opts?: { animated?: boolean }) => void } | null>(null);

  useEffect(() => {
    void (async () => {
      setMode(await readPlayMode());
      setMuted(await readNourMute());
    })();
  }, []);

  const active = turns[cursor.activeIndex] ?? null;
  const visible = visibleWindow(turns as never, historyFloor, cursor.activeIndex);

  const persist = useCallback(
    (turn: LessonChatTurnDto, doneStep: boolean) => {
      const resume = turnToResume(turn as never);
      markChatResume(day, resume, targetLang);
      if (doneStep && !doneSteps.current.has(turn.stepId)) {
        doneSteps.current.add(turn.stepId);
        markStepDone(
          day,
          turn.stepId,
          { item_index: resume.item_index, turn_index: resume.turn_index },
          targetLang,
        );
      }
    },
    [day, targetLang],
  );

  const playTeacher = useCallback(
    (turn: LessonChatTurnDto) => {
      queueRef.current?.stop();
      if (muted) return;
      const items = turn.teacher
        .filter((b) => b.audio_url)
        .map((b, i) => ({
          id: `t-${turn.index}-${i}`,
          url: b.audio_url!,
          kind: 'helper' as const,
        }));
      if (!items.length) return;
      const q = new PlaybackQueue(items);
      queueRef.current = q;
      void q.start();
    },
    [muted],
  );

  useEffect(() => {
    if (showResumeGate || !active || mode !== 'chat') return;
    setAnswerUnlocked(false);
    setContentUnlocked(!needsContentGate(active.content.kind));
    setWhyOpen(false);
    setFeedback(null);
    playTeacher(active);
    persist(active, false);
    // scroll to end
    requestAnimationFrame(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    });
  }, [active?.index, showResumeGate, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const arrowDimmed = (() => {
    if (!active) return true;
    const kind = active.content.kind;
    if (needsAnswerGate(kind) && !answerUnlocked) return true;
    if (needsContentGate(kind) && !contentUnlocked) return true;
    return false;
  })();

  function advance() {
    if (!active || arrowDimmed) return;
    persist(active, true);
    const next = completeTurn(turns as never, cursor);
    setCursor(next);
    if (next.completed) {
      markLessonFinished(day, targetLang);
    }
  }

  function toggleMode() {
    const next: PlayMode = mode === 'chat' ? 'pages' : 'chat';
    setMode(next);
    void writePlayMode(next);
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    void writeNourMute(next);
    if (next) queueRef.current?.stop();
  }

  if (!turns.length) {
    return (
      <View style={styles.centered}>
        <Text style={styles.error}>{t('lesson.loadError')}</Text>
      </View>
    );
  }

  const stepIndex = Math.max(
    0,
    chatSteps.findIndex((s) => s.id === active?.stepId),
  );

  const header = (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {active?.stepTitle ?? t('home.title')}
        </Text>
        <Text style={styles.headerMeta}>
          {t('lesson.stepOf', {
            current: stepIndex + 1,
            total: Math.max(chatSteps.length, 1),
          })}
        </Text>
      </View>
      <Pressable onPress={toggleMute} style={styles.chip}>
        <Text style={styles.chipText}>
          {muted ? t('lesson.muteOn') : t('lesson.muteOff')}
        </Text>
      </Pressable>
      <Pressable onPress={toggleMode} style={styles.chipPrimary}>
        <Text style={styles.chipPrimaryText}>
          {mode === 'chat' ? t('lesson.pages') : t('lesson.chat')}
        </Text>
      </Pressable>
    </View>
  );

  if (mode === 'pages') {
    return (
      <View style={styles.root}>
        {header}
        <PagesMode
          day={day}
          steps={chatSteps}
          activeStepId={active?.stepId ?? null}
          onOpenStep={(stepId) => {
            const idx = turns.findIndex((t) => t.stepId === stepId);
            if (idx >= 0) {
              setCursor(startCursor(idx));
              setHistoryFloor(idx);
              setMode('chat');
              void writePlayMode('chat');
            }
          }}
        />
      </View>
    );
  }

  if (showResumeGate && active) {
    return (
      <View style={styles.root}>
        {header}
        <View style={styles.resumeBox}>
          <Text style={styles.resumeTitle}>{t('lesson.resumeTitle')}</Text>
          <Pressable
            style={styles.btn}
            onPress={() => setShowResumeGate(false)}
          >
            <Text style={styles.btnText}>{t('lesson.resumeContinue')}</Text>
          </Pressable>
          <Pressable
            style={styles.btnGhost}
            onPress={() => {
              setCursor(startCursor(0));
              setHistoryFloor(0);
              setShowResumeGate(false);
            }}
          >
            <Text style={styles.btnGhostText}>{t('lesson.resumeRestart')}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {header}
      <ScrollView
        ref={scrollRef as never}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
      >
        {visible.map((turn) => {
          const isCurrent = turn.index === cursor.activeIndex;
          const chips = remainingChips(
            turn.chips as never,
            usedChips[turn.index] ?? [],
          );
          return (
            <View key={turn.index} style={styles.turn}>
              {turn.teacher.map((bubble, i) => (
                <View key={`${turn.index}-t-${i}`} style={styles.nourBubble}>
                  <Text style={styles.nourText}>{bubble.text}</Text>
                </View>
              ))}
              <TurnContent
                turn={turn}
                pack={payload.pack}
                story={payload.story}
                isCurrent={isCurrent}
                muted={muted}
                onUnlock={() => setContentUnlocked(true)}
                onAnswered={(ok) => {
                  setAnswerUnlocked(true);
                  setFeedback(ok ? t('lesson.correct') : t('lesson.tryAgain'));
                  if (ok) {
                    setTimeout(() => advance(), 700);
                  }
                }}
              />
              {isCurrent && whyOpen && turn.why ? (
                <View style={styles.nourBubble}>
                  <Text style={styles.nourText}>{turn.why}</Text>
                </View>
              ) : null}
              {isCurrent && feedback ? (
                <Text
                  style={[
                    styles.feedback,
                    feedback === t('lesson.correct')
                      ? { color: tokens.success }
                      : { color: tokens.attention },
                  ]}
                >
                  {feedback}
                </Text>
              ) : null}
              {isCurrent && chips.length > 0 && !needsAnswerGate(turn.content.kind)
                ? chips.map((chip) => {
                    const label =
                      'label' in chip && typeof chip.label === 'string'
                        ? chip.label
                        : chip.id;
                    return (
                      <Pressable
                        key={chip.id}
                        style={styles.replyChip}
                        onPress={() => {
                          setUsedChips((prev) => ({
                            ...prev,
                            [turn.index]: [
                              ...(prev[turn.index] ?? []),
                              chip.id,
                            ],
                          }));
                          if (chip.id === 'why') setWhyOpen(true);
                        }}
                      >
                        <Text style={styles.replyChipText}>{label}</Text>
                      </Pressable>
                    );
                  })
                : null}
            </View>
          );
        })}
        {cursor.completed ? (
          <View style={styles.resumeBox}>
            <Text style={styles.resumeTitle}>{t('lesson.endTitle')}</Text>
            <Pressable
              style={styles.btn}
              onPress={() => router.replace('/(tabs)')}
            >
              <Text style={styles.btnText}>{t('lesson.endHome')}</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>

      {!cursor.completed ? (
        <Pressable
          style={[styles.fab, arrowDimmed && styles.fabDim]}
          disabled={arrowDimmed}
          onPress={advance}
          accessibilityLabel={t('lesson.advance')}
        >
          <Text style={styles.fabText}>↓</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: tokens.paper },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  error: { fontSize: 16, color: tokens.ink },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: tokens.line,
    backgroundColor: tokens.paper,
  },
  headerTitle: { fontSize: 16, fontWeight: '700', color: tokens.ink },
  headerMeta: { fontSize: 12, color: tokens.inkMuted },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: tokens.panel,
  },
  chipText: { fontSize: 11, color: tokens.inkMuted, fontWeight: '600' },
  chipPrimary: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: tokens.primaryTint,
  },
  chipPrimaryText: { fontSize: 12, color: tokens.primary, fontWeight: '700' },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, gap: 16, paddingBottom: 100 },
  turn: { gap: 10 },
  nourBubble: {
    alignSelf: 'flex-end',
    maxWidth: '88%',
    backgroundColor: tokens.primaryTint,
    borderRadius: 16,
    borderBottomEndRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  nourText: { fontSize: 15, color: tokens.ink, lineHeight: 22 },
  feedback: { fontSize: 14, fontWeight: '700' },
  replyChip: {
    alignSelf: 'flex-start',
    backgroundColor: tokens.panel,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  replyChipText: { fontSize: 14, color: tokens.ink, fontWeight: '600' },
  fab: {
    position: 'absolute',
    end: 20,
    bottom: 28,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: tokens.primary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  fabDim: { opacity: 0.35 },
  fabText: { color: '#fff', fontSize: 28, fontWeight: '700', marginTop: -2 },
  resumeBox: { padding: 24, gap: 12 },
  resumeTitle: { fontSize: 18, fontWeight: '700', color: tokens.ink },
  btn: {
    backgroundColor: tokens.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  btnGhost: {
    backgroundColor: tokens.panel,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  btnGhostText: { color: tokens.ink, fontWeight: '600', fontSize: 15 },
});
