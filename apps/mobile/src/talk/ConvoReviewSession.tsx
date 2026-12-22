import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  ConvoReviewPackStatusSchema,
  ConvoReviewStartResponseSchema,
  ConvoReviewTurnResponseSchema,
  castDisplayName,
  castVoice,
  isConvoReviewPass,
  parsePtReply,
  tokens,
  type ChatLine,
  type ConvoReviewCurrent,
  type ConvoReviewStartResponse,
} from '@a-z-talkie/shared';
import type { MicPhase } from '../audio/useMobileMic';
import { apiFetch } from '../lib/api';
import { formatCount } from '../lib/formatLocale';
import { ScreenLoading } from '../ui/ScreenLoading';
import { latinFont, uiFont } from '../ui/type';
import { ChatModePill } from './ChatModePill';
import { TalkComposer } from './TalkComposer';
import { TalkHeader } from './TalkHeader';
import { TalkLine } from './TalkLine';
import { VoiceStage } from './VoiceStage';
import {
  readChatUiMode,
  writeChatUiMode,
  type ChatUiMode,
} from './prefs';
import { playTalkTts, stopTalkTts } from './tts';
import { reportAiReply } from '../lib/reportAiReply';
import { LimitSheet } from '../usage/LimitSheet';
import { useUsage } from '../usage/useUsage';
import { useTalkKeepAwake } from '../usage/keepAwake';
import { parseLimitReached, type LimitReachedPayload } from '../lib/errors';

type Phase =
  | 'loading'
  | 'building'
  | 'empty'
  | 'flagged'
  | 'error'
  | 'ready'
  | 'done';

type Bubble =
  | { id: string; kind: 'scene'; title: string }
  | { id: string; kind: 'nour'; lines: string[] }
  | {
      id: string;
      kind: 'character';
      speaker?: string;
      tl: string;
      ar?: string;
    }
  | {
      id: string;
      kind: 'learner';
      text: string;
      mark?: 'correct' | 'fixed' | 'wrong';
    }
  | { id: string; kind: 'hint'; text: string }
  | { id: string; kind: 'tip'; text: string }
  | { id: string; kind: 'also_say'; tl: string }
  | {
      id: string;
      kind: 'correct_fixed';
      learnerText: string;
      correctedTl: string;
      feedbackEg?: string;
    };

function splitEgLines(text: string): string[] {
  const parts = text
    .split(/(?<=[.!?؟…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length ? parts : [text.trim()].filter(Boolean);
}

function nid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

export function ConvoReviewSession() {
  const { t } = useTranslation();
  const router = useRouter();
  useTalkKeepAwake();
  const { remaining, reload: reloadUsage } = useUsage('review_turns');
  const [limitHit, setLimitHit] = useState<LimitReachedPayload | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [message, setMessage] = useState('');
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [busy, setBusy] = useState(false);
  const [uiMode, setUiMode] = useState<ChatUiMode>('voice');
  const [voiceUiState, setVoiceUiState] = useState<{
    phase: MicPhase;
    level: number;
  }>({ phase: 'idle', level: 0 });
  const [sceneTitle, setSceneTitle] = useState<string | null>(null);
  const [helpWords, setHelpWords] = useState<string | null>(null);
  const [fillText, setFillText] = useState<string | null>(null);
  const [chips, setChips] = useState<Array<'continue' | 'done'> | null>(null);
  const [people, setPeople] = useState<Set<string>>(new Set());
  const [firstTryCorrect, setFirstTryCorrect] = useState(0);
  const [revisit, setRevisit] = useState<string[]>([]);
  const [openMeanings, setOpenMeanings] = useState<Record<string, boolean>>({});
  const windowKeyRef = useRef<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const attemptByBeat = useRef<Record<string, number>>({});
  const sessionRef = useRef<ConvoReviewStartResponse | null>(null);

  const goBack = useCallback(() => {
    stopTalkTts();
    router.replace('/(tabs)/talk');
  }, [router]);

  const pushOpening = useCallback((ready: ConvoReviewStartResponse) => {
    const next: Bubble[] = [];
    const current = ready.current;
    if (current?.scene_title) setSceneTitle(current.scene_title);
    if (current?.narration_eg) {
      next.push({
        id: nid('nar'),
        kind: 'nour',
        lines: splitEgLines(current.narration_eg),
      });
    }
    if (current?.character_line) {
      next.push({
        id: nid('line'),
        kind: 'character',
        speaker: current.speaker,
        tl: current.character_line,
        ar: current.character_ar,
      });
      if (current.speaker) {
        setPeople((prev) => new Set(prev).add(current.speaker!));
      }
    }
    setHelpWords(current?.help_first_words ?? null);
    setBubbles(next);
    if (current?.narration_eg) {
      void playTalkTts({ text: current.narration_eg, lang: 'ar' });
    } else if (current?.character_line) {
      void playTalkTts({
        text: current.character_line,
        lang: 'pt',
        voice: castVoice(current.speaker),
      });
    }
  }, []);

  const start = useCallback(async () => {
    setPhase('loading');
    setMessage(t('talk.preparingConvo'));
    const res = await apiFetch('/api/v2/convo-review/start', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      setPhase('error');
      setMessage(t('talk.convoError'));
      return;
    }
    const parsed = ConvoReviewStartResponseSchema.safeParse(await res.json());
    if (!parsed.success) {
      setPhase('error');
      setMessage(t('talk.convoError'));
      return;
    }
    const data = parsed.data;
    if (data.status === 'empty') {
      setPhase('empty');
      setMessage(t('talk.emptyConvo'));
      return;
    }
    if (data.status === 'building') {
      setPhase('building');
      setMessage(t('talk.preparingConvo'));
      windowKeyRef.current = data.window_key ?? null;
      return;
    }
    if (data.status === 'flagged') {
      setPhase('flagged');
      setMessage(t('talk.flaggedConvo'));
      return;
    }
    if (data.status === 'ready' && data.session_id) {
      sessionRef.current = data;
      setPhase('ready');
      pushOpening(data);
    }
  }, [pushOpening, t]);

  useEffect(() => {
    void readChatUiMode().then(setUiMode);
    void start();
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      stopTalkTts();
    };
  }, [start]);

  useEffect(() => {
    if (phase !== 'building' || !windowKeyRef.current) return;
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      const key = windowKeyRef.current;
      if (!key) return;
      const res = await apiFetch(
        `/api/v2/convo-review/pack-status?window_key=${encodeURIComponent(key)}`,
      );
      if (!res.ok) return;
      const parsed = ConvoReviewPackStatusSchema.safeParse(await res.json());
      if (!parsed.success) return;
      if (parsed.data.status === 'ready') {
        if (pollRef.current) clearInterval(pollRef.current);
        void start();
      } else if (parsed.data.status === 'flagged') {
        if (pollRef.current) clearInterval(pollRef.current);
        setPhase('flagged');
        setMessage(t('talk.flaggedConvo'));
      }
    }, 1200);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [phase, start, t]);

  async function submit(extra?: {
    quit?: boolean;
    continue_scene?: boolean;
    text?: string;
    input_mode?: 'spoken' | 'typed';
  }) {
    const currentSession = sessionRef.current;
    if (!currentSession?.session_id || busy) return;
    stopTalkTts();
    setBusy(true);
    setChips(null);
    const learnerText = (extra?.text ?? '').trim();
    const beatId = currentSession.current?.beat_id;
    if (learnerText && !extra?.quit && !extra?.continue_scene) {
      setBubbles((b) => [
        ...b,
        { id: nid('me'), kind: 'learner', text: learnerText },
      ]);
      if (beatId) {
        attemptByBeat.current[beatId] =
          (attemptByBeat.current[beatId] ?? 0) + 1;
      }
    }
    try {
      const res = await apiFetch('/api/v2/convo-review/turn', {
        method: 'POST',
        body: JSON.stringify({
          session_id: currentSession.session_id,
          text: learnerText,
          input_mode: extra?.input_mode ?? 'typed',
          quit: extra?.quit,
          continue_scene: extra?.continue_scene,
        }),
      });
      const hit = await parseLimitReached(res);
      if (hit) {
        setLimitHit(hit);
        return;
      }
      void reloadUsage();
      const parsed = ConvoReviewTurnResponseSchema.safeParse(await res.json());
      if (!parsed.success) return;
      const data = parsed.data;
      const add: Bubble[] = [];
      const verdict = String(data.verdict ?? '');
      const passVerdict = isConvoReviewPass(verdict);

      if (passVerdict) {
        const attempts = beatId ? attemptByBeat.current[beatId] ?? 1 : 1;
        if (attempts === 1) setFirstTryCorrect((n) => n + 1);
        const mark =
          verdict === 'correct_fixed' ? ('fixed' as const) : ('correct' as const);
        setBubbles((prev) =>
          prev.map((b) =>
            b.kind === 'learner' && b.id.startsWith('me_')
              ? { ...b, mark }
              : b,
          ),
        );
      }

      if (data.shown?.courtesy_tip_eg) {
        add.push({
          id: nid('tip'),
          kind: 'tip',
          text: data.shown.courtesy_tip_eg,
        });
      }

      if (
        (verdict === 'correct_fixed' ||
          verdict === 'gave_answer' ||
          verdict === 'fits_context') &&
        data.shown?.fix_line
      ) {
        add.push({
          id: nid('fix'),
          kind: 'correct_fixed',
          learnerText,
          correctedTl: data.shown.fix_line,
          feedbackEg: data.shown.hint_eg,
        });
        if (verdict === 'gave_answer') {
          setRevisit((r) =>
            r.includes(data.shown!.fix_line!)
              ? r
              : [...r, data.shown!.fix_line!],
          );
        }
      }

      if (data.shown?.also_say_tl) {
        add.push({ id: nid('also'), kind: 'also_say', tl: data.shown.also_say_tl });
      }

      if (data.shown?.hint_eg && !data.shown?.fix_line && !passVerdict) {
        add.push({ id: nid('hint'), kind: 'hint', text: data.shown.hint_eg });
        setBubbles((prev) =>
          prev.map((b) =>
            b.kind === 'learner' && b.id.startsWith('me_')
              ? { ...b, mark: 'wrong' as const }
              : b,
          ),
        );
      }

      const nextSceneTitle = data.shown?.scene_title;
      if (nextSceneTitle && nextSceneTitle !== sceneTitle) {
        add.push({ id: nid('scene'), kind: 'scene', title: nextSceneTitle });
        setSceneTitle(nextSceneTitle);
      }

      if (data.shown?.narration_eg) {
        add.push({
          id: nid('nar2'),
          kind: 'nour',
          lines: splitEgLines(data.shown.narration_eg),
        });
      }
      if (data.shown?.bridge_tl) {
        add.push({
          id: nid('bridge'),
          kind: 'character',
          speaker: data.shown.speaker ?? currentSession.current?.speaker,
          tl: data.shown.bridge_tl,
        });
      }
      if (data.shown?.next_line) {
        add.push({
          id: nid('next'),
          kind: 'character',
          speaker: data.shown.speaker ?? currentSession.current?.speaker,
          tl: data.shown.next_line,
          ar: data.shown.next_line_ar,
        });
      }
      if (data.shown?.character_line) {
        add.push({
          id: nid('char2'),
          kind: 'character',
          speaker: data.shown.speaker ?? currentSession.current?.speaker,
          tl: data.shown.character_line,
          ar: data.shown.character_ar,
        });
        const sp = data.shown.speaker ?? currentSession.current?.speaker;
        if (sp) setPeople((prev) => new Set(prev).add(sp));
      }

      if (add.length) setBubbles((b) => [...b, ...add]);
      if (data.shown?.chips) setChips(data.shown.chips);
      if (data.shown?.help_first_words != null) {
        setHelpWords(data.shown.help_first_words || null);
      }
      if (data.current) {
        const nextCurrent: ConvoReviewCurrent = {
          ...currentSession.current,
          ...data.current,
        };
        const nextSession = { ...currentSession, current: nextCurrent };
        sessionRef.current = nextSession;
        if (data.current.scene_title) setSceneTitle(data.current.scene_title);
        if (data.current.help_first_words != null) {
          setHelpWords(data.current.help_first_words || null);
        }
      }

      const speak = add.find((b) => b.kind === 'character' || b.kind === 'nour');
      if (speak?.kind === 'nour') {
        void playTalkTts({ text: speak.lines.join(' '), lang: 'ar' });
      } else if (speak?.kind === 'character') {
        void playTalkTts({
          text: speak.tl,
          lang: 'pt',
          voice: castVoice(speak.speaker),
        });
      }

      if (data.done || data.verdict === 'quit') setPhase('done');
    } finally {
      setBusy(false);
    }
  }

  const voiceLines: ChatLine[] = useMemo(() => {
    const lines: ChatLine[] = [];
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i]!;
      if (b.kind === 'character') {
        lines.unshift(...parsePtReply(b.tl));
        break;
      }
    }
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i]!;
      if (b.kind === 'nour') {
        lines.unshift(
          ...b.lines.map((text) => ({
            kind: 'eg' as const,
            spans: [{ kind: 'eg' as const, text }],
            text,
          })),
        );
        break;
      }
    }
    const lastFix = [...bubbles]
      .reverse()
      .find((b) => b.kind === 'correct_fixed' || b.kind === 'hint');
    if (lastFix?.kind === 'hint') {
      lines.push({
        kind: 'eg',
        spans: [{ kind: 'eg', text: lastFix.text }],
        text: lastFix.text,
      });
    }
    if (lastFix?.kind === 'correct_fixed') {
      lines.push({
        kind: 'pt',
        spans: [{ kind: 'pt', text: lastFix.correctedTl }],
        text: lastFix.correctedTl,
      });
    }
    return lines;
  }, [bubbles]);

  if (phase === 'loading' || phase === 'building') {
    return (
      <View style={{ flex: 1, backgroundColor: tokens.paper }}>
        <TalkHeader
          title={t('talk.convoReviewTitle')}
          onBack={goBack}
          backLabel={t('talk.back')}
        />
        <ScreenLoading label={message || t('talk.preparingConvo')} />
      </View>
    );
  }

  if (phase === 'empty' || phase === 'flagged' || phase === 'error') {
    return (
      <View style={{ flex: 1, backgroundColor: tokens.paper }}>
        <TalkHeader
          title={t('talk.convoReviewTitle')}
          onBack={goBack}
          backLabel={t('talk.back')}
        />
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            gap: 16,
          }}
        >
          <Text
            style={[
              { textAlign: 'center', fontSize: 16, color: tokens.ink },
              uiFont(),
            ]}
          >
            {message}
          </Text>
          {phase !== 'empty' ? (
            <Pressable
              onPress={() => router.replace('/(tabs)/review')}
              style={{
                borderRadius: 999,
                borderWidth: 1,
                borderColor: tokens.line,
                paddingHorizontal: 16,
                paddingVertical: 10,
              }}
            >
              <Text style={[{ color: tokens.ink }, uiFont()]}>
                {t('talk.goReview')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: tokens.paper }}>
      <TalkHeader
        title={t('talk.convoReviewTitle')}
        subtitle={
          remaining != null
            ? t('talk.remaining', { count: remaining })
            : sceneTitle
        }
        onBack={goBack}
        backLabel={t('talk.back')}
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

      {phase === 'done' && uiMode === 'voice' ? (
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          <EndCard
            peopleCount={Math.max(1, people.size)}
            firstTryCorrect={firstTryCorrect}
            revisit={revisit}
            onBack={goBack}
          />
        </ScrollView>
      ) : uiMode === 'voice' && phase === 'ready' ? (
        <VoiceStage
          lines={voiceLines}
          listening={voiceUiState.phase === 'recording'}
          micPhase={voiceUiState.phase}
          micLevel={voiceUiState.level}
          listeningLabel={t('practice.recording')}
          transcribingLabel={t('practice.transcribing')}
          onPressPt={(tl) =>
            setOpenMeanings((prev) => ({ ...prev, [tl]: !prev[tl] }))
          }
        />
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: 24 }}
        >
          {bubbles.map((b) => {
            if (b.kind === 'scene') {
              return (
                <Text
                  key={b.id}
                  style={[
                    {
                      alignSelf: 'center',
                      fontSize: 12,
                      color: tokens.inkMuted,
                    },
                    uiFont(),
                  ]}
                >
                  {b.title}
                </Text>
              );
            }
            if (b.kind === 'nour' || b.kind === 'hint' || b.kind === 'tip') {
              const text = b.kind === 'nour' ? b.lines.join(' ') : b.text;
              return (
                <View
                  key={b.id}
                  style={{
                    backgroundColor:
                      b.kind === 'hint' ? tokens.attentionBg : tokens.panel,
                    borderRadius: 16,
                    padding: 12,
                  }}
                >
                  <TalkLine text={text} />
                </View>
              );
            }
            if (b.kind === 'character') {
              return (
                <View
                  key={b.id}
                  style={{
                    alignSelf: 'flex-start',
                    maxWidth: '92%',
                    backgroundColor: tokens.card,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: tokens.line,
                    padding: 12,
                    gap: 6,
                  }}
                >
                  <Text style={[{ fontSize: 12, color: tokens.inkMuted }, latinFont]}>
                    {castDisplayName(b.speaker)}
                  </Text>
                  <Pressable
                    onLongPress={() => {
                      Alert.alert(t('common.reportReply'), undefined, [
                        { text: t('settings.deleteConfirmNo'), style: 'cancel' },
                        {
                          text: t('common.reportReply'),
                          onPress: () => {
                            void reportAiReply({
                              messageText: b.tl,
                              surface: 'practice',
                              note: t('common.reportReason'),
                            }).then((ok) =>
                              Alert.alert(
                                ok
                                  ? t('common.reportSent')
                                  : t('common.reportFailed'),
                              ),
                            );
                          },
                        },
                      ]);
                    }}
                    onPress={() =>
                      setOpenMeanings((prev) => ({
                        ...prev,
                        [b.tl]: !prev[b.tl],
                      }))
                    }
                  >
                    <Text style={[{ fontSize: 17, color: tokens.ink }, latinFont]}>
                      {b.tl}
                    </Text>
                    {openMeanings[b.tl] && b.ar ? (
                      <Text
                        style={[{ fontSize: 13, color: tokens.inkMuted }, uiFont()]}
                      >
                        {b.ar}
                      </Text>
                    ) : null}
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      void playTalkTts({
                        text: b.tl,
                        lang: 'pt',
                        voice: castVoice(b.speaker),
                      })
                    }
                  >
                    <Text style={[{ color: tokens.primary }, uiFont()]}>
                      {t('talk.listen')}
                    </Text>
                  </Pressable>
                </View>
              );
            }
            if (b.kind === 'learner') {
              return (
                <View key={b.id} style={{ alignSelf: 'flex-end', maxWidth: '85%' }}>
                  <View
                    style={{
                      backgroundColor: tokens.primary,
                      borderRadius: 20,
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                    }}
                  >
                    <TalkLine text={b.text} color={tokens.paper} />
                  </View>
                  {b.mark === 'correct' || b.mark === 'fixed' ? (
                    <Text
                      style={[
                        { color: tokens.success, fontSize: 12, textAlign: 'right' },
                        uiFont('semibold'),
                      ]}
                    >
                      ✓
                    </Text>
                  ) : null}
                </View>
              );
            }
            if (b.kind === 'correct_fixed') {
              return (
                <View
                  key={b.id}
                  style={{
                    backgroundColor: tokens.attentionBg,
                    borderRadius: 16,
                    padding: 12,
                    gap: 4,
                  }}
                >
                  <Text style={[{ fontSize: 15, color: tokens.ink }, latinFont]}>
                    {b.correctedTl}
                  </Text>
                  {b.feedbackEg ? (
                    <TalkLine text={b.feedbackEg} />
                  ) : null}
                </View>
              );
            }
            if (b.kind === 'also_say') {
              return (
                <View
                  key={b.id}
                  style={{
                    backgroundColor: tokens.primaryTint,
                    borderRadius: 16,
                    padding: 12,
                    gap: 4,
                  }}
                >
                  <Text style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}>
                    {t('talk.alsoSay')}
                  </Text>
                  <Text style={[{ fontSize: 15, color: tokens.ink }, latinFont]}>
                    {b.tl}
                  </Text>
                </View>
              );
            }
            return null;
          })}
          {phase === 'done' ? (
            <EndCard
              peopleCount={Math.max(1, people.size)}
              firstTryCorrect={firstTryCorrect}
              revisit={revisit}
              onBack={goBack}
            />
          ) : null}
        </ScrollView>
      )}

      {phase === 'ready' && chips ? (
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'center',
            gap: 8,
            paddingHorizontal: 12,
            paddingBottom: 8,
          }}
        >
          {chips.includes('continue') ? (
            <Pressable
              onPress={() => void submit({ continue_scene: true })}
              style={{
                borderRadius: 999,
                borderWidth: 1,
                borderColor: tokens.primary,
                paddingHorizontal: 12,
                paddingVertical: 8,
              }}
            >
              <Text style={[{ color: tokens.ink }, uiFont()]}>
                {t('talk.continueScene')}
              </Text>
            </Pressable>
          ) : null}
          {chips.includes('done') ? (
            <Pressable
              onPress={() => void submit({ quit: true })}
              style={{
                borderRadius: 999,
                borderWidth: 1,
                borderColor: tokens.line,
                paddingHorizontal: 12,
                paddingVertical: 8,
              }}
            >
              <Text style={[{ color: tokens.ink }, uiFont()]}>
                {t('talk.doneScene')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {phase === 'ready' ? (
        <TalkComposer
          layout={uiMode}
          busy={busy}
          fillText={fillText}
          onFillConsumed={() => setFillText(null)}
          onSend={(text, meta) =>
            void submit({
              text,
              input_mode: meta.via === 'text' ? 'typed' : 'spoken',
            })
          }
          onHint={
            helpWords
              ? () => {
                  setFillText(helpWords);
                }
              : undefined
          }
          onVoiceStateChange={setVoiceUiState}
          sttLanguage="pt-PT"
        />
      ) : null}
      <LimitSheet hit={limitHit} onLater={() => setLimitHit(null)} />
    </View>
  );
}

function EndCard({
  peopleCount,
  firstTryCorrect,
  revisit,
  onBack,
}: {
  peopleCount: number;
  firstTryCorrect: number;
  revisit: string[];
  onBack: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View
      style={{
        backgroundColor: tokens.card,
        borderRadius: 20,
        padding: 20,
        gap: 12,
        borderWidth: 1,
        borderColor: tokens.line,
      }}
    >
      <Text
        style={[
          { fontSize: 18, color: tokens.ink, textAlign: 'center' },
          uiFont('bold'),
        ]}
      >
        {t('talk.endTitle')}
      </Text>
      <Text style={[{ color: tokens.ink }, uiFont()]}>
        {t('talk.talkedWith', { count: formatCount(peopleCount) })}
      </Text>
      <Text style={[{ color: tokens.ink }, uiFont()]}>
        {t('talk.firstTry', { count: formatCount(firstTryCorrect) })}
      </Text>
      {revisit.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {revisit.slice(0, 6).map((label) => (
            <Text
              key={label}
              style={[
                {
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: tokens.line,
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  color: tokens.ink,
                },
                latinFont,
              ]}
            >
              {label}
            </Text>
          ))}
        </View>
      ) : null}
      <Pressable
        onPress={onBack}
        style={{
          minHeight: 48,
          borderRadius: 16,
          backgroundColor: tokens.primary,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={[{ color: tokens.paper }, uiFont('bold')]}>
          {t('talk.back')}
        </Text>
      </Pressable>
    </View>
  );
}
