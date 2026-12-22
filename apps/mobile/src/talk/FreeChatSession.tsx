import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  ChatCorrectResponseSchema,
  ChatHintResponseSchema,
  ChatStartResponseSchema,
  ChatTranslateResponseSchema,
  chatLessonFromMetrics,
  chatLessonPausedFromMetrics,
  createIncrementalPtParser,
  extractPtOnly,
  parsePtReply,
  tokens,
  type ChatCorrection,
  type ChatLeaveChip,
  type ChatLessonMetrics,
  type ChatLine,
  type ChatMode,
} from '@a-z-talkie/shared';
import type { MicPhase } from '../audio/useMobileMic';
import { apiFetch } from '../lib/api';
import { reportAiReply } from '../lib/reportAiReply';
import { ScreenLoading } from '../ui/ScreenLoading';
import { Icon } from '../ui/Icon';
import { latinFont, uiFont } from '../ui/type';
import { ChatModePill } from './ChatModePill';
import { TalkComposer } from './TalkComposer';
import { TalkHeader } from './TalkHeader';
import { TalkLine } from './TalkLine';
import { StarterChips, VoiceStage } from './VoiceStage';
import {
  readChatUiMode,
  writeChatUiMode,
  type ChatUiMode,
} from './prefs';
import { streamChatTurn } from './streamChatTurn';
import { LimitSheet } from '../usage/LimitSheet';
import { useUsage } from '../usage/useUsage';
import { useTalkKeepAwake } from '../usage/keepAwake';
import { parseLimitReached, type LimitReachedPayload } from '../lib/errors';
import { playTalkLines, playTalkTts, stopTalkTts } from './tts';
import { formatCount } from '../lib/formatLocale';

type UiMessage =
  | {
      id: string;
      kind: 'user';
      text: string;
      correction?: ChatCorrection | null;
    }
  | {
      id: string;
      kind: 'assistant';
      raw: string;
      lines: ChatLine[];
      streaming?: boolean;
      task?: string | null;
      repeat?: ChatLessonMetrics['repeat'];
      fix?: ChatLessonMetrics['fix'];
      leaveChips?: ChatLeaveChip[] | null;
      blockComplete?: ChatLessonMetrics['block_complete'];
    };

function bid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function lessonStatus(lesson: unknown): string | null {
  if (!lesson || typeof lesson !== 'object') return null;
  const status = (lesson as { status?: unknown }).status;
  return typeof status === 'string' ? status : null;
}

export function FreeChatSession({
  mode,
  bankTopicId,
  initialTeachText,
}: {
  mode: ChatMode;
  bankTopicId?: string;
  initialTeachText?: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const customMode = mode === 'custom';
  useTalkKeepAwake();
  const { remaining, reload: reloadUsage } = useUsage('chat_turns');
  const [limitHit, setLimitHit] = useState<LimitReachedPayload | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [uiMode, setUiMode] = useState<ChatUiMode>('voice');
  const [voiceUiState, setVoiceUiState] = useState<{
    phase: MicPhase;
    level: number;
  }>({ phase: 'idle', level: 0 });
  const [menuOpen, setMenuOpen] = useState(false);
  const [hint, setHint] = useState<{ tl: string; ar: string } | null>(null);
  const [hintBusy, setHintBusy] = useState(false);
  const [fillText, setFillText] = useState<string | null>(null);
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [openMeanings, setOpenMeanings] = useState<Record<string, boolean>>({});
  const [lesson, setLesson] = useState<ChatLessonMetrics | null>(null);
  const [lessonActive, setLessonActive] = useState(false);
  const [lessonPaused, setLessonPaused] = useState(false);
  const scrollRef = useRef<{
    scrollToEnd: (opts?: { animated?: boolean }) => void;
  } | null>(null);
  const sessionRef = useRef<string | null>(null);
  const bootstrapped = useRef(false);

  const goBack = useCallback(() => {
    stopTalkTts();
    if (customMode) router.replace('/talk/custom');
    else router.replace('/(tabs)/talk');
  }, [customMode, router]);

  const loadSession = useCallback(
    async (fresh = false) => {
      setBootError(null);
      setBusy(true);
      stopTalkTts();
      try {
        const body: Record<string, unknown> = { mode };
        if (mode === 'free' || fresh || bankTopicId || initialTeachText) {
          body.fresh = true;
        }
        if (customMode && bankTopicId) body.bank_topic_id = bankTopicId;
        const res = await apiFetch('/api/v2/chat/start', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        if (!res.ok) throw new Error(`start_${res.status}`);
        const parsed = ChatStartResponseSchema.safeParse(await res.json());
        if (!parsed.success) throw new Error('start_shape');
        sessionRef.current = parsed.data.session_id;
        setSessionId(parsed.data.session_id);
        setMessages(
          (parsed.data.messages ?? []).map((m, i) =>
            m.role === 'user'
              ? { id: `h_u_${i}`, kind: 'user' as const, text: m.text }
              : {
                  id: `h_a_${i}`,
                  kind: 'assistant' as const,
                  raw: m.text,
                  lines: parsePtReply(m.text),
                },
          ),
        );
        setHint(null);
        setLesson(null);
        const statusNow = lessonStatus(parsed.data.lesson);
        setLessonActive(customMode && statusNow === 'active');
        setLessonPaused(customMode && statusNow === 'paused');
        return parsed.data;
      } catch {
        setBootError(t('talk.chatOpenError'));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [mode, bankTopicId, initialTeachText, customMode, t],
  );

  useEffect(() => {
    void readChatUiMode().then(setUiMode);
  }, []);

  const send = useCallback(
    async (
      text: string,
      opts?: {
        quit_lesson?: boolean;
        continue_lesson?: boolean;
        pause_lesson?: boolean;
        resume_lesson?: boolean;
        open_lesson?: boolean;
      },
    ) => {
      const sid = sessionRef.current;
      const trimmed = text.trim();
      if (!sid || busy || !trimmed) return;
      stopTalkTts();
      setBusy(true);
      setHint(null);
      setStatus(null);
      const userId = bid('u');
      const asstId = bid('a');
      setMessages((prev) => [
        ...prev,
        { id: userId, kind: 'user', text: trimmed },
        {
          id: asstId,
          kind: 'assistant',
          raw: '',
          lines: [],
          streaming: true,
        },
      ]);

      if (!opts?.quit_lesson && !opts?.open_lesson && !lessonActive) {
        const lastAsst = [...messages]
          .reverse()
          .find((m) => m.kind === 'assistant');
        const character_tl =
          lastAsst && lastAsst.kind === 'assistant'
            ? extractPtOnly(lastAsst.raw)
            : undefined;
        void apiFetch('/api/v2/chat/correct', {
          method: 'POST',
          body: JSON.stringify({
            session_id: sid,
            text: trimmed,
            character_tl,
          }),
        })
          .then(async (r) => {
            if (!r.ok) return;
            const parsed = ChatCorrectResponseSchema.safeParse(await r.json());
            if (!parsed.success || !parsed.data.correction) return;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === userId && m.kind === 'user'
                  ? { ...m, correction: parsed.data.correction }
                  : m,
              ),
            );
          })
          .catch(() => undefined);
      }

      const splitter = createIncrementalPtParser();
      let raw = '';
      const result = await streamChatTurn(
        {
          session_id: sid,
          text: trimmed,
          ...(opts?.quit_lesson ? { quit_lesson: true } : {}),
          ...(opts?.continue_lesson ? { continue_lesson: true } : {}),
          ...(opts?.pause_lesson ? { pause_lesson: true } : {}),
          ...(opts?.resume_lesson ? { resume_lesson: true } : {}),
          ...(opts?.open_lesson ? { open_lesson: true } : {}),
        },
        {
          onStatus: (m) => setStatus(m),
          onMeaning: (tl, ar) =>
            setTranslations((prev) => (prev[tl] ? prev : { ...prev, [tl]: ar })),
          onDelta: (chunk) => {
            setStatus(null);
            raw += chunk;
            const finished = splitter.push(chunk);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === asstId && m.kind === 'assistant'
                  ? {
                      ...m,
                      raw,
                      lines: finished.length
                        ? [...m.lines, ...finished]
                        : m.lines,
                      streaming: true,
                    }
                  : m,
              ),
            );
          },
          onDone: (ev) => {
            setStatus(null);
            splitter.flush();
            const reply = ev.reply || raw;
            const metricsLesson = chatLessonFromMetrics(ev.metrics);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === asstId && m.kind === 'assistant'
                  ? {
                      ...m,
                      raw: reply,
                      lines: parsePtReply(reply),
                      streaming: false,
                      task: customMode ? metricsLesson?.task_eg ?? null : null,
                      repeat: customMode ? metricsLesson?.repeat ?? null : null,
                      fix: customMode ? metricsLesson?.fix ?? null : null,
                      leaveChips: customMode
                        ? metricsLesson?.chips ?? null
                        : null,
                      blockComplete: customMode
                        ? metricsLesson?.block_complete ?? null
                        : null,
                    }
                  : m,
              ),
            );
            if (customMode) {
              setLesson(metricsLesson);
              setLessonActive(metricsLesson?.status === 'active');
              setLessonPaused(chatLessonPausedFromMetrics(ev.metrics));
            }
            void playTalkLines(parsePtReply(reply));
          },
          onError: () => {
            setMessages((prev) => prev.filter((m) => m.id !== asstId));
            setBootError(t('talk.loadError'));
          },
          onLimit: (hit) => setLimitHit(hit),
        },
      );

      if (result === 'cap') {
        setMessages((prev) =>
          prev.filter((m) => m.id !== asstId && m.id !== userId),
        );
      }
      void reloadUsage();
      setBusy(false);
      requestAnimationFrame(() =>
        scrollRef.current?.scrollToEnd({ animated: true }),
      );
    },
    [busy, customMode, lessonActive, messages, t],
  );

  useEffect(() => {
    bootstrapped.current = false;
    void (async () => {
      const data = await loadSession(mode === 'free');
      if (!data?.session_id || bootstrapped.current) return;
      bootstrapped.current = true;
      if (customMode && bankTopicId && lessonStatus(data.lesson) === 'active') {
        void send('يلا نبدأ', { open_lesson: true });
      } else if (customMode && initialTeachText?.trim()) {
        void send(initialTeachText.trim());
      }
    })();
    return () => stopTalkTts();
    // send is recreated often; bootstrap once per mount params
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadSession, mode, customMode, bankTopicId, initialTeachText]);

  async function onToggleMeaning(tl: string) {
    setOpenMeanings((prev) => {
      const opening = !prev[tl];
      if (opening && !translations[tl]) {
        void (async () => {
          try {
            const res = await apiFetch('/api/v2/chat/translate', {
              method: 'POST',
              body: JSON.stringify({ text: tl, context: tl }),
            });
            const hit = await parseLimitReached(res);
            if (hit) {
              setLimitHit(hit);
              return;
            }
            if (!res.ok) return;
            const parsed = ChatTranslateResponseSchema.safeParse(await res.json());
            if (parsed.success) {
              setTranslations((cur) =>
                cur[tl] ? cur : { ...cur, [tl]: parsed.data.ar },
              );
            }
          } catch {
            /* ignore */
          }
        })();
      }
      return { ...prev, [tl]: opening };
    });
  }

  async function onHint() {
    if (!sessionId || hintBusy) return;
    setHintBusy(true);
    try {
      const res = await apiFetch('/api/v2/chat/hint', {
        method: 'POST',
        body: JSON.stringify({ session_id: sessionId }),
      });
      const hit = await parseLimitReached(res);
      if (hit) {
        setLimitHit(hit);
        return;
      }
      if (!res.ok) return;
      const parsed = ChatHintResponseSchema.safeParse(await res.json());
      if (parsed.success) {
        setHint({ tl: parsed.data.tl, ar: parsed.data.ar ?? '' });
      }
    } finally {
      setHintBusy(false);
    }
  }

  function report(text: string) {
    Alert.alert(t('common.reportReply'), undefined, [
      { text: t('settings.deleteConfirmNo'), style: 'cancel' },
      {
        text: t('common.reportReply'),
        onPress: () => {
          void reportAiReply({
            messageText: text,
            surface: 'chat',
            sessionId: sessionId ?? undefined,
            note: t('common.reportReason'),
          }).then((ok) =>
            Alert.alert(ok ? t('common.reportSent') : t('common.reportFailed')),
          );
        },
      },
    ]);
  }

  if (bootError && !sessionId) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          gap: 12,
          padding: 24,
          backgroundColor: tokens.paper,
        }}
      >
        <Text style={[{ color: tokens.attention }, uiFont()]}>{bootError}</Text>
        <Pressable
          onPress={() => void loadSession(true)}
          style={{
            backgroundColor: tokens.primary,
            borderRadius: 12,
            paddingHorizontal: 20,
            paddingVertical: 12,
          }}
        >
          <Text style={[{ color: tokens.paper }, uiFont('semibold')]}>
            {t('talk.retry')}
          </Text>
        </Pressable>
      </View>
    );
  }

  if (!sessionId) {
    return <ScreenLoading label={t('talk.loading')} />;
  }

  const latestAssistant = [...messages]
    .reverse()
    .find((m) => m.kind === 'assistant');
  const empty = messages.length === 0;
  const starters = [
    t('talk.starterDay'),
    t('talk.starterHello'),
    t('talk.starterNews'),
  ];
  const stage = (lesson?.block_index ?? 0) + 1;
  const taskIndex = Math.max(0, lesson?.task_index ?? 0);

  return (
    <View style={{ flex: 1, backgroundColor: tokens.paper }}>
      <TalkHeader
        title={t('talk.nour')}
        subtitle={
          remaining != null
            ? t('talk.remaining', { count: remaining })
            : t('talk.nourRole')
        }
        titleLtr
        onBack={goBack}
        backLabel={t('talk.back')}
        right={
          <Pressable
            onPress={() => setMenuOpen((v) => !v)}
            accessibilityLabel={t('talk.menu')}
            style={{
              width: 40,
              height: 40,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="more_horiz" size={24} color={tokens.ink} />
          </Pressable>
        }
      />
      {menuOpen ? (
        <View
          style={{
            position: 'absolute',
            top: 72,
            end: 12,
            zIndex: 20,
            backgroundColor: tokens.card,
            borderRadius: 16,
            padding: 4,
            borderWidth: 1,
            borderColor: tokens.line,
            minWidth: 160,
          }}
        >
          <Pressable
            onPress={() => {
              setMenuOpen(false);
              bootstrapped.current = false;
              void (async () => {
                const data = await loadSession(true);
                if (!data?.session_id) return;
                bootstrapped.current = true;
                if (
                  customMode &&
                  bankTopicId &&
                  lessonStatus(data.lesson) === 'active'
                ) {
                  void send('يلا نبدأ', { open_lesson: true });
                } else if (customMode && initialTeachText?.trim()) {
                  void send(initialTeachText.trim());
                }
              })();
            }}
            style={{ paddingHorizontal: 12, paddingVertical: 10 }}
          >
            <Text style={[{ fontSize: 14, color: tokens.ink }, uiFont()]}>
              {t('talk.newChat')}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {customMode && (lessonActive || lessonPaused) ? (
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingHorizontal: 12,
            paddingTop: 8,
            gap: 8,
          }}
        >
          {lessonActive ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: tokens.line,
                paddingHorizontal: 12,
                paddingVertical: 6,
              }}
            >
              <Text style={[{ fontSize: 12, color: tokens.primary }, uiFont('semibold')]}>
                {t('talk.stage', { stage: formatCount(stage) })}
              </Text>
              <View style={{ flexDirection: 'row', gap: 4 }}>
                {[0, 1, 2].map((i) => (
                  <View
                    key={i}
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 3,
                      backgroundColor:
                        i <= taskIndex ? tokens.primary : tokens.line,
                    }}
                  />
                ))}
              </View>
            </View>
          ) : (
            <View />
          )}
          {lessonActive && !busy ? (
            <Pressable
              onPress={() => void send('خلّصنا الدرس', { quit_lesson: true })}
              style={{
                borderRadius: 999,
                borderWidth: 1,
                borderColor: tokens.line,
                paddingHorizontal: 12,
                paddingVertical: 6,
              }}
            >
              <Text style={[{ fontSize: 13, color: tokens.ink }, uiFont()]}>
                {t('talk.lessonDone')}
              </Text>
            </Pressable>
          ) : null}
          {lessonPaused && !busy ? (
            <Pressable
              onPress={() => void send('كمّل الدرس', { resume_lesson: true })}
              style={{
                borderRadius: 999,
                borderWidth: 1,
                borderColor: tokens.primary,
                paddingHorizontal: 12,
                paddingVertical: 6,
              }}
            >
              <Text style={[{ fontSize: 13, color: tokens.ink }, uiFont()]}>
                {t('talk.resumeLesson')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <View style={{ paddingTop: 8, paddingBottom: 4 }}>
        <ChatModePill
          mode={uiMode}
          onChange={(next) => {
            setUiMode(next);
            void writeChatUiMode(next);
            stopTalkTts();
            setVoiceUiState({ phase: 'idle', level: 0 });
          }}
        />
      </View>

      {bootError ? (
        <Text
          style={[
            {
              marginHorizontal: 12,
              color: tokens.attention,
              textAlign: 'center',
            },
            uiFont(),
          ]}
        >
          {bootError}
        </Text>
      ) : null}

      {uiMode === 'voice' ? (
        <VoiceStage
          lines={
            latestAssistant && latestAssistant.kind === 'assistant'
              ? latestAssistant.lines
              : []
          }
          listening={voiceUiState.phase === 'recording'}
          micPhase={voiceUiState.phase}
          micLevel={voiceUiState.level}
          listeningLabel={t('practice.recording')}
          transcribingLabel={t('practice.transcribing')}
          translations={translations}
          openMeanings={openMeanings}
          onPressPt={(tl) => void onToggleMeaning(tl)}
          emptySlot={
            !customMode && empty ? (
              <StarterChips
                labels={starters}
                disabled={!sessionId || busy}
                onPick={(s) => void send(s)}
              />
            ) : null
          }
          footer={
            customMode &&
            latestAssistant &&
            latestAssistant.kind === 'assistant' ? (
              <View style={{ gap: 8 }}>
                {latestAssistant.task ? (
                  <View
                    style={{
                      backgroundColor: tokens.primaryTint,
                      borderRadius: 12,
                      padding: 8,
                    }}
                  >
                    <Text
                      style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}
                    >
                      {t('talk.taskLabel')}
                    </Text>
                    <Text style={[{ fontSize: 14, color: tokens.ink }, uiFont()]}>
                      {latestAssistant.task}
                    </Text>
                  </View>
                ) : null}
                {latestAssistant.repeat?.target_tl ? (
                  <View
                    style={{
                      backgroundColor: tokens.attentionBg,
                      borderRadius: 12,
                      padding: 8,
                    }}
                  >
                    <Text
                      style={[{ fontSize: 12, color: tokens.attention }, uiFont()]}
                    >
                      {t('talk.sayAgain')}
                    </Text>
                    <Text style={[{ fontSize: 15, color: tokens.ink }, latinFont]}>
                      {latestAssistant.repeat.target_tl}
                    </Text>
                  </View>
                ) : null}
                {latestAssistant.fix?.corrected_tl ? (
                  <View
                    style={{
                      backgroundColor: tokens.attentionBg,
                      borderRadius: 12,
                      padding: 8,
                    }}
                  >
                    <Text style={[{ fontSize: 15, color: tokens.ink }, latinFont]}>
                      {latestAssistant.fix.corrected_tl}
                    </Text>
                    {latestAssistant.fix.feedback_eg ? (
                      <Text
                        style={[{ fontSize: 13, color: tokens.inkMuted }, uiFont()]}
                      >
                        {latestAssistant.fix.feedback_eg}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
                {latestAssistant.leaveChips?.length ? (
                  <View
                    style={{
                      flexDirection: 'row',
                      flexWrap: 'wrap',
                      gap: 8,
                      justifyContent: 'center',
                    }}
                  >
                    {latestAssistant.leaveChips.map((chip) => (
                      <Pressable
                        key={chip.id}
                        onPress={() =>
                          void send(chip.label, {
                            continue_lesson: chip.id === 'continue_lesson',
                            pause_lesson: chip.id === 'pause_lesson',
                          })
                        }
                        style={{
                          borderRadius: 999,
                          borderWidth: 1,
                          borderColor: tokens.line,
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                        }}
                      >
                        <Text
                          style={[{ fontSize: 13, color: tokens.ink }, uiFont()]}
                        >
                          {chip.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null
          }
        />
      ) : (
        <ScrollView
          ref={scrollRef as never}
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 24 }}
          onContentSizeChange={() =>
            scrollRef.current?.scrollToEnd({ animated: true })
          }
        >
          {!customMode && empty ? (
            <StarterChips
              labels={starters}
              disabled={!sessionId || busy}
              onPick={(s) => void send(s)}
            />
          ) : null}
          {messages.map((m) =>
            m.kind === 'user' ? (
              <View key={m.id} style={{ alignSelf: 'flex-end', maxWidth: '85%' }}>
                <View
                  style={{
                    backgroundColor: tokens.primary,
                    borderRadius: 20,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                  }}
                >
                  <TalkLine text={m.text} color={tokens.paper} />
                </View>
                {m.correction ? (
                  <View
                    style={{
                      marginTop: 6,
                      backgroundColor: tokens.attentionBg,
                      borderRadius: 14,
                      padding: 10,
                      gap: 4,
                    }}
                  >
                    <Text
                      style={[
                        { fontSize: 12, color: tokens.attention },
                        uiFont('semibold'),
                      ]}
                    >
                      {t('talk.correctionTitle')}
                    </Text>
                    <Text style={[{ fontSize: 15, color: tokens.ink }, latinFont]}>
                      {m.correction.corrected_tl}
                    </Text>
                    {m.correction.note_eg ? (
                      <Text
                        style={[{ fontSize: 13, color: tokens.inkMuted }, uiFont()]}
                      >
                        {m.correction.note_eg}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
            ) : (
              <Pressable
                key={m.id}
                onLongPress={
                  m.raw.trim() ? () => report(m.raw) : undefined
                }
                style={{
                  alignSelf: 'flex-start',
                  maxWidth: '92%',
                  backgroundColor: tokens.panel,
                  borderRadius: 16,
                  padding: 12,
                  gap: 8,
                }}
              >
                <TalkLine
                  lines={m.lines}
                  translations={translations}
                  openMeanings={openMeanings}
                  onPressPt={(tl) => void onToggleMeaning(tl)}
                />
                {m.streaming && !m.lines.length ? (
                  <Text style={[{ color: tokens.inkMuted }, uiFont()]}>…</Text>
                ) : null}
                {m.task ? (
                  <View
                    style={{
                      backgroundColor: tokens.primaryTint,
                      borderRadius: 12,
                      padding: 8,
                    }}
                  >
                    <Text
                      style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}
                    >
                      {t('talk.taskLabel')}
                    </Text>
                    <Text style={[{ fontSize: 14, color: tokens.ink }, uiFont()]}>
                      {m.task}
                    </Text>
                  </View>
                ) : null}
                {m.repeat?.target_tl ? (
                  <View
                    style={{
                      backgroundColor: tokens.attentionBg,
                      borderRadius: 12,
                      padding: 8,
                    }}
                  >
                    <Text
                      style={[{ fontSize: 12, color: tokens.attention }, uiFont()]}
                    >
                      {t('talk.sayAgain')}
                    </Text>
                    <Text style={[{ fontSize: 15, color: tokens.ink }, latinFont]}>
                      {m.repeat.target_tl}
                    </Text>
                  </View>
                ) : null}
                {m.fix?.corrected_tl ? (
                  <View
                    style={{
                      backgroundColor: tokens.attentionBg,
                      borderRadius: 12,
                      padding: 8,
                    }}
                  >
                    <Text style={[{ fontSize: 15, color: tokens.ink }, latinFont]}>
                      {m.fix.corrected_tl}
                    </Text>
                    {m.fix.feedback_eg ? (
                      <Text
                        style={[{ fontSize: 13, color: tokens.inkMuted }, uiFont()]}
                      >
                        {m.fix.feedback_eg}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
                {m.blockComplete ? (
                  <Text style={[{ fontSize: 13, color: tokens.ink }, uiFont()]}>
                    {m.blockComplete.filler_eg}
                  </Text>
                ) : null}
                {m.leaveChips?.length ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {m.leaveChips.map((chip) => (
                      <Pressable
                        key={chip.id}
                        onPress={() =>
                          void send(chip.label, {
                            continue_lesson: chip.id === 'continue_lesson',
                            pause_lesson: chip.id === 'pause_lesson',
                          })
                        }
                        style={{
                          borderRadius: 999,
                          borderWidth: 1,
                          borderColor: tokens.line,
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                        }}
                      >
                        <Text style={[{ fontSize: 13, color: tokens.ink }, uiFont()]}>
                          {chip.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </Pressable>
            ),
          )}
          {status ? (
            <Text
              style={[
                { textAlign: 'center', color: tokens.inkMuted, fontSize: 12 },
                uiFont(),
              ]}
            >
              {status}
            </Text>
          ) : null}
        </ScrollView>
      )}

      {hint ? (
        <Pressable
          onLongPress={() => report(`${hint.tl} ${hint.ar}`.trim())}
          onPress={() => {
            setFillText(hint.tl);
            setHint(null);
          }}
          style={{
            marginHorizontal: 12,
            marginBottom: 4,
            flexDirection: 'row',
            gap: 8,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: tokens.line,
            backgroundColor: tokens.card,
            padding: 10,
            alignItems: 'center',
          }}
        >
          <View style={{ flex: 1 }}>
            <Text style={[{ fontSize: 14, color: tokens.ink }, latinFont]}>
              {hint.tl}
            </Text>
            {hint.ar ? (
              <Text style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}>
                {hint.ar}
              </Text>
            ) : null}
          </View>
          <Pressable
            onPress={() => void playTalkTts({ text: hint.tl, lang: 'pt' })}
          >
            <Icon name="volume_up" size={20} color={tokens.primary} />
          </Pressable>
        </Pressable>
      ) : null}

      <TalkComposer
        layout={uiMode}
        busy={busy}
        disabled={!sessionId}
        hintBusy={hintBusy}
        fillText={fillText}
        onFillConsumed={() => setFillText(null)}
        onSend={(text) => void send(text)}
        onHint={() => void onHint()}
        onVoiceStateChange={setVoiceUiState}
        autoDetectLanguage={!lessonActive}
        sttLanguage={lessonActive ? 'pt-PT' : undefined}
      />
      <LimitSheet hit={limitHit} onLater={() => setLimitHit(null)} />
    </View>
  );
}
