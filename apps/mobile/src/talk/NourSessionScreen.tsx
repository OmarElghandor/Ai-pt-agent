import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  NourSessionStartResponseSchema,
  NourSessionStateResponseSchema,
  sessionPtLines,
  sessionPtTextForAudio,
  sessionTranslationFor,
  tokens,
  type NourSessionCorrection,
  type NourSessionEndSummary,
  type NourSessionMessage,
} from '@a-z-talkie/shared';
import type { MicPhase } from '../audio/useMobileMic';
import { apiFetch } from '../lib/api';
import { reportAiReply } from '../lib/reportAiReply';
import { Icon } from '../ui/Icon';
import { ScreenLoading } from '../ui/ScreenLoading';
import { latinFont, uiFont } from '../ui/type';
import { useTalkKeepAwake } from '../usage/keepAwake';
import { ChatModePill } from './ChatModePill';
import { TalkComposer } from './TalkComposer';
import { TalkHeader } from './TalkHeader';
import { TalkLine } from './TalkLine';
import { VoiceStage } from './VoiceStage';
import {
  readChatUiMode,
  readNourSessionId,
  writeChatUiMode,
  writeNourSessionId,
  type ChatUiMode,
} from './prefs';
import { streamNourSessionTurn } from './streamNourSessionTurn';
import { playTalkTts, stopTalkTts } from './tts';

type UiMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  translation_ar?: string | null;
  correction?: NourSessionCorrection | null;
  streaming?: boolean;
};

type LoadedSession = {
  id: string;
  topic?: string | null;
  topicTitleEg?: string | null;
  status: 'active' | 'closed';
  messages: NourSessionMessage[];
  endSummary?: NourSessionEndSummary | null;
};

function fromState(messages: NourSessionMessage[]): UiMessage[] {
  return messages.map((message, index) => ({
    id: `${message.role}-${index}`,
    role: message.role,
    text: message.text,
    translation_ar: message.translation_ar ?? null,
    correction: message.correction ?? null,
  }));
}

async function fetchSessionState(sessionId: string): Promise<LoadedSession | null> {
  const res = await apiFetch(
    `/api/v2/session/state?session_id=${encodeURIComponent(sessionId)}`,
  );
  if (!res.ok) return null;
  const parsed = NourSessionStateResponseSchema.safeParse(await res.json());
  if (!parsed.success) return null;
  const s = parsed.data.session;
  return {
    id: s.id,
    topic: s.topic ?? null,
    topicTitleEg: parsed.data.topic_title_eg ?? s.topic ?? null,
    status: s.status === 'closed' ? 'closed' : 'active',
    messages: s.messages,
    endSummary: s.end_summary ?? null,
  };
}

async function createSession(fresh: boolean): Promise<LoadedSession> {
  const res = await apiFetch('/api/v2/session/start', {
    method: 'POST',
    body: JSON.stringify({ topic: 'seasons', fresh }),
  });
  if (!res.ok) throw new Error(`start_${res.status}`);
  const parsed = NourSessionStartResponseSchema.safeParse(await res.json());
  if (!parsed.success) throw new Error('start_invalid');
  return {
    id: parsed.data.session_id,
    topic: parsed.data.topic ?? null,
    topicTitleEg: parsed.data.topic_title_eg ?? parsed.data.topic ?? null,
    status: parsed.data.status === 'closed' ? 'closed' : 'active',
    messages: parsed.data.messages,
    endSummary: null,
  };
}

function CorrectionCard({
  correction,
  title,
  listenLabel,
}: {
  correction: NourSessionCorrection;
  title: string;
  listenLabel: string;
}) {
  const note = correction.ar?.trim() || correction.note_eg?.trim() || '';
  return (
    <View
      style={{
        marginTop: 6,
        maxWidth: '100%',
        borderRadius: 16,
        backgroundColor: tokens.attentionBg,
        paddingHorizontal: 12,
        paddingVertical: 10,
        gap: 4,
      }}
    >
      <Text
        style={[
          { fontSize: 12, color: tokens.warningText, textAlign: 'right' },
          uiFont('semibold'),
        ]}
      >
        {title}
      </Text>
      <Text
        style={[
          {
            fontSize: 14,
            color: tokens.ink,
            writingDirection: 'ltr',
            textAlign: 'left',
          },
          latinFont,
        ]}
      >
        {correction.corrected_tl}
      </Text>
      {note ? (
        <Text
          style={[
            { fontSize: 12, color: tokens.inkMuted, textAlign: 'right' },
            uiFont(),
          ]}
        >
          {note}
        </Text>
      ) : null}
      <Pressable
        onPress={() => void playTalkTts({ text: correction.corrected_tl, lang: 'pt' })}
        accessibilityLabel={listenLabel}
        style={{
          marginTop: 4,
          alignSelf: 'flex-start',
          width: 32,
          height: 32,
          borderRadius: 16,
          backgroundColor: tokens.primary,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="volume_up" size={18} color={tokens.paper} />
      </Pressable>
    </View>
  );
}

function SessionClosedCard({
  title,
  resetLabel,
  backLabel,
  usedWords,
  busy,
  onReset,
  onBack,
}: {
  title: string;
  resetLabel: string;
  backLabel: string;
  usedWords: string[];
  busy: boolean;
  onReset: () => void;
  onBack: () => void;
}) {
  return (
    <View
      style={{
        width: '100%',
        borderRadius: 20,
        borderWidth: 1,
        borderColor: tokens.line,
        backgroundColor: tokens.card,
        padding: 20,
        gap: 14,
      }}
    >
      <View style={{ alignItems: 'center', gap: 8 }}>
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: 24,
            backgroundColor: tokens.primaryTint,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={[{ fontSize: 22, color: tokens.primary }, uiFont('bold')]}>
            ✓
          </Text>
        </View>
        <Text
          style={[
            { fontSize: 18, color: tokens.ink, textAlign: 'center' },
            uiFont('bold'),
          ]}
        >
          {title}
        </Text>
      </View>

      {usedWords.length > 0 ? (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          {usedWords.slice(0, 8).map((word) => (
            <View
              key={word}
              style={{
                borderRadius: 999,
                borderWidth: 1,
                borderColor: tokens.line,
                backgroundColor: tokens.panel,
                paddingHorizontal: 12,
                paddingVertical: 5,
              }}
            >
              <Text
                style={[
                  { fontSize: 12, color: tokens.ink, writingDirection: 'ltr' },
                  latinFont,
                ]}
              >
                {word}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={{ gap: 8 }}>
        <Pressable
          disabled={busy}
          onPress={onReset}
          style={{
            minHeight: 48,
            borderRadius: 16,
            backgroundColor: tokens.primary,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: busy ? 0.5 : 1,
          }}
        >
          <Text style={[{ fontSize: 14, color: tokens.paper }, uiFont('bold')]}>
            {resetLabel}
          </Text>
        </Pressable>
        <Pressable
          onPress={onBack}
          style={{
            minHeight: 44,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: tokens.line,
            backgroundColor: tokens.card,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={[{ fontSize: 14, color: tokens.ink }, uiFont('semibold')]}>
            {backLabel}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

export function NourSessionScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  useTalkKeepAwake();

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [topicTitle, setTopicTitle] = useState<string | null>(null);
  const [status, setStatus] = useState<'active' | 'closed'>('active');
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [endSummary, setEndSummary] = useState<NourSessionEndSummary | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uiMode, setUiMode] = useState<ChatUiMode>('voice');
  const [voiceUiState, setVoiceUiState] = useState<{
    phase: MicPhase;
    level: number;
  }>({ phase: 'idle', level: 0 });
  const [openById, setOpenById] = useState<Record<string, boolean>>({});
  const [voiceTranslationOpen, setVoiceTranslationOpen] = useState(false);
  const uiModeRef = useRef<ChatUiMode>('voice');
  const scrollRef = useRef<{
    scrollToEnd: (opts?: { animated?: boolean }) => void;
  } | null>(null);

  useEffect(() => {
    uiModeRef.current = uiMode;
  }, [uiMode]);

  const applySession = useCallback((loaded: LoadedSession) => {
    setSessionId(loaded.id);
    if (loaded.topicTitleEg) setTopicTitle(loaded.topicTitleEg);
    setStatus(loaded.status);
    setMessages(fromState(loaded.messages));
    setEndSummary(loaded.endSummary ?? null);
    void writeNourSessionId(loaded.id);
  }, []);

  const goBack = useCallback(() => {
    stopTalkTts();
    router.replace('/(tabs)/talk');
  }, [router]);

  useEffect(() => {
    let alive = true;
    setBusy(true);
    setError(null);
    void (async () => {
      const mode = await readChatUiMode();
      if (!alive) return;
      setUiMode(mode);
      uiModeRef.current = mode;

      try {
        const stored = await readNourSessionId();
        let loaded: LoadedSession | null = null;
        if (stored) {
          const existing = await fetchSessionState(stored);
          if (existing?.status === 'active') loaded = existing;
        }
        if (!loaded) {
          loaded = await createSession(false);
        }
        if (alive) applySession(loaded);
      } catch {
        if (alive) setError(t('talk.sessionError'));
      } finally {
        if (alive) setBusy(false);
      }
    })();
    return () => {
      alive = false;
      stopTalkTts();
    };
  }, [applySession, t]);

  const resetFresh = useCallback(async () => {
    if (busy) return;
    stopTalkTts();
    setBusy(true);
    setError(null);
    setOpenById({});
    setVoiceTranslationOpen(false);
    await writeNourSessionId(null);
    try {
      const fresh = await createSession(true);
      applySession(fresh);
      if (uiModeRef.current === 'voice') {
        const opening = [...fresh.messages]
          .reverse()
          .find((m) => m.role === 'assistant');
        const ptAudio = opening ? sessionPtTextForAudio(opening.text) : '';
        if (ptAudio) void playTalkTts({ text: ptAudio, lang: 'pt' });
      }
    } catch {
      setError(t('talk.sessionError'));
    } finally {
      setBusy(false);
    }
  }, [applySession, busy, t]);

  const send = useCallback(
    async (textOverride: string) => {
      const text = textOverride.trim();
      if (!sessionId || !text || busy || status !== 'active') return;
      stopTalkTts();
      setVoiceTranslationOpen(false);
      const userId = `user-${messages.length}`;
      const assistantId = `assistant-${messages.length + 1}`;
      setBusy(true);
      setError(null);
      setMessages((prev) => [
        ...prev,
        { id: userId, role: 'user', text },
        { id: assistantId, role: 'assistant', text: '', streaming: true },
      ]);

      let raw = '';
      let translationAr: string | null = null;
      let correction: NourSessionCorrection | null = null;
      let closed = false;
      let summary: NourSessionEndSummary | null = null;
      let failed = false;

      try {
        const outcome = await streamNourSessionTurn(
          { session_id: sessionId, text },
          {
            onDelta: (chunk) => {
              raw += chunk;
              const snapshot = raw;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, text: snapshot, streaming: true }
                    : m,
                ),
              );
            },
            onDone: (ev) => {
              if (ev.reply != null) raw = ev.reply;
              if (ev.translation_ar !== undefined) {
                translationAr = ev.translation_ar ?? null;
              }
              if (ev.correction !== undefined) {
                correction = ev.correction ?? null;
              }
              if (ev.status === 'closed') closed = true;
              if (ev.end_summary) summary = ev.end_summary;
            },
            onError: () => {
              failed = true;
            },
          },
        );
        if (outcome === 'error' || failed) {
          throw new Error('turn_failed');
        }
        const latest = await fetchSessionState(sessionId);
        if (latest) {
          applySession(latest);
        } else {
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id === userId) return { ...m, correction };
              if (m.id === assistantId) {
                return {
                  ...m,
                  text: raw,
                  translation_ar: translationAr,
                  streaming: false,
                };
              }
              return m;
            }),
          );
          if (summary) setEndSummary(summary);
          if (closed) setStatus('closed');
        }
        if (uiModeRef.current === 'voice' && raw.trim()) {
          const ptAudio = sessionPtTextForAudio(raw);
          if (ptAudio) void playTalkTts({ text: ptAudio, lang: 'pt' });
        }
      } catch {
        setError(t('talk.sessionError'));
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
      } finally {
        setBusy(false);
      }
    },
    [applySession, busy, messages.length, sessionId, status, t],
  );

  const report = useCallback(
    (messageText: string) => {
      Alert.alert(t('common.reportReply'), undefined, [
        { text: t('settings.deleteConfirmNo'), style: 'cancel' },
        {
          text: t('common.reportReply'),
          onPress: () => {
            void reportAiReply({
              messageText,
              surface: 'chat',
              sessionId: sessionId ?? undefined,
              note: t('common.reportReason'),
            }).then((ok) =>
              Alert.alert(
                ok ? t('common.reportSent') : t('common.reportFailed'),
              ),
            );
          },
        },
      ]);
    },
    [sessionId, t],
  );

  const latestCorrectionId = useMemo(
    () =>
      [...messages]
        .reverse()
        .find((m) => m.role === 'user' && m.correction)?.id,
    [messages],
  );

  const voiceState = useMemo(() => {
    const latestAssistant = [...messages]
      .reverse()
      .find((m) => m.role === 'assistant');
    const lastUserIndex = messages.findLastIndex((m) => m.role === 'user');
    const lastAssistantIndex = messages.findLastIndex(
      (m) => m.role === 'assistant',
    );
    const latestCorrectedUser = [...messages]
      .reverse()
      .find((m) => m.role === 'user' && m.correction);
    const latestCorrectedIndex = latestCorrectedUser
      ? messages.findIndex((m) => m.id === latestCorrectedUser.id)
      : -1;
    const latestCorrection =
      latestCorrectedUser &&
      (latestCorrectedIndex === lastUserIndex ||
        latestCorrectedIndex === lastAssistantIndex - 1)
        ? latestCorrectedUser.correction ?? null
        : null;
    const ptLines = latestAssistant ? sessionPtLines(latestAssistant.text) : [];
    const ptAudio = latestAssistant
      ? sessionPtTextForAudio(latestAssistant.text)
      : '';
    const translation = latestAssistant
      ? sessionTranslationFor(latestAssistant)
      : null;
    return {
      latestAssistant,
      latestCorrection,
      ptLines,
      ptAudio,
      translation,
    };
  }, [messages]);

  const usedWords = endSummary?.used ?? [];
  const nourLabel = t('talk.nour');

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: tokens.panel }}
    >
      <TalkHeader
        title={t('talk.session')}
        subtitle={topicTitle}
        subtitlePill
        onBack={goBack}
        backLabel={t('talk.back')}
        right={
          <Pressable
            disabled={busy}
            onPress={() => void resetFresh()}
            style={{
              borderRadius: 999,
              borderWidth: 1,
              borderColor: tokens.line,
              backgroundColor: tokens.panel,
              paddingHorizontal: 12,
              paddingVertical: 6,
              opacity: busy ? 0.5 : 1,
            }}
          >
            <Text
              style={[{ fontSize: 12, color: tokens.ink }, uiFont('semibold')]}
            >
              {t('talk.sessionReset')}
            </Text>
          </Pressable>
        }
      />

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

      {error ? (
        <View
          style={{
            marginHorizontal: 12,
            marginBottom: 4,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: tokens.line,
            backgroundColor: tokens.card,
            paddingHorizontal: 12,
            paddingVertical: 8,
          }}
        >
          <Text
            style={[
              { fontSize: 13, color: tokens.danger, textAlign: 'center' },
              uiFont(),
            ]}
          >
            {error}
          </Text>
        </View>
      ) : null}

      {busy && messages.length === 0 ? (
        <ScreenLoading label={t('talk.loading')} />
      ) : uiMode === 'voice' ? (
        status === 'closed' ? (
          <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 24 }}>
            <SessionClosedCard
              title={t('talk.sessionClosed')}
              resetLabel={t('talk.sessionReset')}
              backLabel={t('talk.back')}
              usedWords={usedWords}
              busy={busy}
              onReset={() => void resetFresh()}
              onBack={goBack}
            />
          </ScrollView>
        ) : (
          <VoiceStage
            lines={voiceState.ptLines}
            listening={voiceUiState.phase === 'recording'}
            micPhase={voiceUiState.phase}
            micLevel={voiceUiState.level}
            listeningLabel={t('practice.recording')}
            transcribingLabel={t('practice.transcribing')}
            streaming={Boolean(voiceState.latestAssistant?.streaming)}
            streamingLabel={t('talk.streaming')}
            translationText={voiceState.translation}
            translationOpen={voiceTranslationOpen}
            onToggleTranslation={() => setVoiceTranslationOpen((v) => !v)}
            showTranslationLabel={t('talk.showTranslation')}
            hideTranslationLabel={t('talk.hideTranslation')}
            listenLabel={t('talk.listen')}
            onPlayAudio={
              voiceState.ptAudio
                ? () => void playTalkTts({ text: voiceState.ptAudio, lang: 'pt' })
                : undefined
            }
            footer={
              voiceState.latestCorrection ? (
                <CorrectionCard
                  correction={voiceState.latestCorrection}
                  title={t('talk.correctionTitle')}
                  listenLabel={t('talk.listen')}
                />
              ) : null
            }
          />
        )
      ) : (
        <ScrollView
          ref={scrollRef as never}
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 24 }}
          onContentSizeChange={() =>
            scrollRef.current?.scrollToEnd({ animated: true })
          }
        >
          {messages.map((message) => {
            if (message.role === 'user') {
              return (
                <View
                  key={message.id}
                  style={{
                    alignSelf: 'flex-end',
                    maxWidth: '85%',
                    alignItems: 'flex-end',
                  }}
                >
                  <View
                    style={{
                      minWidth: 100,
                      borderRadius: 20,
                      borderTopEndRadius: 6,
                      backgroundColor: tokens.primary,
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                    }}
                  >
                    <TalkLine text={message.text} color={tokens.paper} />
                  </View>
                  {message.correction && message.id === latestCorrectionId ? (
                    <CorrectionCard
                      correction={message.correction}
                      title={t('talk.correctionTitle')}
                      listenLabel={t('talk.listen')}
                    />
                  ) : null}
                </View>
              );
            }

            const ptLines = sessionPtLines(message.text);
            const ptAudio = sessionPtTextForAudio(message.text);
            const translation = sessionTranslationFor(message);
            const isOpen = Boolean(openById[message.id]);

            return (
              <Pressable
                key={message.id}
                onLongPress={
                  !message.streaming && message.text.trim()
                    ? () => report(message.text)
                    : undefined
                }
                style={{
                  alignSelf: 'flex-start',
                  width: '100%',
                  maxWidth: '92%',
                  borderRadius: 20,
                  borderTopStartRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens.line,
                  backgroundColor: tokens.card,
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                  shadowColor: tokens.ink,
                  shadowOpacity: 0.06,
                  shadowRadius: 8,
                  shadowOffset: { width: 0, height: 2 },
                  elevation: 1,
                }}
              >
                <View
                  style={{
                    marginBottom: 8,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <View
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 16,
                      backgroundColor: tokens.primaryStrong,
                      borderWidth: 2,
                      borderColor: tokens.primaryTint,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text
                      style={[
                        { fontSize: 13, color: tokens.paper },
                        latinFont,
                      ]}
                    >
                      {nourLabel.slice(0, 1).toUpperCase()}
                    </Text>
                  </View>
                  <View>
                    <Text
                      style={[
                        { fontSize: 12, color: tokens.ink },
                        latinFont,
                      ]}
                    >
                      {nourLabel}
                    </Text>
                    {message.streaming ? (
                      <Text
                        style={[
                          { fontSize: 10, color: tokens.inkMuted },
                          uiFont(),
                        ]}
                      >
                        {t('talk.streaming')}
                      </Text>
                    ) : null}
                  </View>
                </View>

                {ptLines.length > 0 ? (
                  <View style={{ gap: 4 }}>
                    {ptLines.map((line, i) => (
                      <Text
                        key={`${message.id}-pt-${i}`}
                        style={[
                          {
                            fontSize: 16,
                            lineHeight: 22,
                            color: tokens.ink,
                            writingDirection: 'ltr',
                            textAlign: 'left',
                          },
                          latinFont,
                        ]}
                      >
                        {line.text}
                      </Text>
                    ))}
                  </View>
                ) : message.text.trim() ? (
                  <TalkLine text={message.text} />
                ) : message.streaming ? (
                  <Text style={[{ fontSize: 18, color: tokens.inkMuted }, latinFont]}>
                    …
                  </Text>
                ) : null}

                {isOpen && translation ? (
                  <View
                    style={{
                      marginTop: 8,
                      borderTopWidth: 1,
                      borderTopColor: tokens.divider,
                      paddingTop: 8,
                    }}
                  >
                    <TalkLine text={translation} color={tokens.ink} />
                  </View>
                ) : null}

                {!message.streaming && message.text.trim() ? (
                  <View
                    style={{
                      marginTop: 10,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    {ptAudio ? (
                      <Pressable
                        onPress={() =>
                          void playTalkTts({ text: ptAudio, lang: 'pt' })
                        }
                        accessibilityLabel={t('talk.listen')}
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 16,
                          backgroundColor: tokens.primaryTint,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Icon name="volume_up" size={18} color={tokens.primary} />
                      </Pressable>
                    ) : (
                      <View />
                    )}
                    {translation ? (
                      <Pressable
                        onPress={() =>
                          setOpenById((prev) => ({
                            ...prev,
                            [message.id]: !prev[message.id],
                          }))
                        }
                        accessibilityLabel={
                          isOpen
                            ? t('talk.hideTranslation')
                            : t('talk.showTranslation')
                        }
                        accessibilityState={{ selected: isOpen }}
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 16,
                          backgroundColor: isOpen
                            ? tokens.panel
                            : 'transparent',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Icon name="translate" size={20} color={tokens.primary} />
                      </Pressable>
                    ) : (
                      <View />
                    )}
                  </View>
                ) : null}
              </Pressable>
            );
          })}

          {status === 'closed' ? (
            <SessionClosedCard
              title={t('talk.sessionClosed')}
              resetLabel={t('talk.sessionReset')}
              backLabel={t('talk.back')}
              usedWords={usedWords}
              busy={busy}
              onReset={() => void resetFresh()}
              onBack={goBack}
            />
          ) : null}
        </ScrollView>
      )}

      {status === 'active' ? (
        <TalkComposer
          layout={uiMode}
          busy={busy || !sessionId}
          disabled={!sessionId}
          autoDetectLanguage
          showAccents
          placeholder={t('talk.sessionPlaceholder')}
          onVoiceStateChange={setVoiceUiState}
          onSend={(text) => void send(text)}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}
