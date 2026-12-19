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
  ChatTranslateResponseSchema,
  ConvoStartResponseSchema,
  SceneCatalogSchema,
  SceneMissionSchema,
  castDisplayName,
  castVoice,
  tokens,
  type SceneMission,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { ScreenLoading } from '../ui/ScreenLoading';
import { reportAiReply } from '../lib/reportAiReply';
import { Icon } from '../ui/Icon';
import { latinFont, uiFont } from '../ui/type';
import { formatCount } from '../lib/formatLocale';
import { TalkComposer } from './TalkComposer';
import { TalkHeader } from './TalkHeader';
import { TalkLine } from './TalkLine';
import {
  reduceConvoEvent,
  streamConvoTurn,
  type ConvoBubble,
  type ConvoStreamState,
} from './streamConvoTurn';
import { playTalkTts, stopTalkTts } from './tts';
import { LimitSheet } from '../usage/LimitSheet';
import { useUsage } from '../usage/useUsage';
import { useTalkKeepAwake } from '../usage/keepAwake';
import { parseLimitReached, type LimitReachedPayload } from '../lib/errors';

type ResultState = {
  alone: number;
  assisted: number;
  key_phrases: string[];
  corrections: Array<{ tl: string; ar?: string }>;
  summary_eg: string;
  end_tips_eg?: string[];
};

export function RoleplayCall({ sceneId }: { sceneId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  useTalkKeepAwake();
  const { remaining, reload: reloadUsage } = useUsage('roleplay_calls');
  const [limitHit, setLimitHit] = useState<LimitReachedPayload | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [titleTl, setTitleTl] = useState('');
  const [titleAr, setTitleAr] = useState('');
  const [characterId, setCharacterId] = useState<string | null>(null);
  const [mission, setMission] = useState<SceneMission | null>(null);
  const [missionOpen, setMissionOpen] = useState(false);
  const [bubbles, setBubbles] = useState<ConvoBubble[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fillText, setFillText] = useState<string | null>(null);
  const [openMeanings, setOpenMeanings] = useState<Record<string, boolean>>({});
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ResultState | null>(null);
  const [nextSceneId, setNextSceneId] = useState<string | null>(null);
  const streamRef = useRef<ConvoStreamState>({ bubbles: [], streamId: null });
  const scrollRef = useRef<{
    scrollToEnd: (opts?: { animated?: boolean }) => void;
  } | null>(null);

  const boot = useCallback(async () => {
    setError(null);
    setResult(null);
    try {
      const [startRes, catalogRes] = await Promise.all([
        apiFetch('/api/v2/convo/start', {
          method: 'POST',
          body: JSON.stringify({ module: 'free', topic_id: sceneId }),
        }),
        apiFetch('/api/v2/roleplay/catalog'),
      ]);
      const startHit = await parseLimitReached(startRes);
      if (startHit) {
        setLimitHit(startHit);
        return;
      }
      if (!startRes.ok) throw new Error(`start_${startRes.status}`);
      void reloadUsage();
      const parsed = ConvoStartResponseSchema.safeParse(await startRes.json());
      if (!parsed.success || !parsed.data.session_id) {
        throw new Error('start_shape');
      }
      setSessionId(parsed.data.session_id);
      setTitleTl(parsed.data.title_tl?.trim() || '');
      setTitleAr(parsed.data.title_ar?.trim() || '');
      setCharacterId(parsed.data.character_id ?? null);
      if (parsed.data.scene_mission) {
        const missionParsed = SceneMissionSchema.safeParse(
          parsed.data.scene_mission,
        );
        if (missionParsed.success) setMission(missionParsed.data);
      }
      if (catalogRes.ok) {
        const catalog = SceneCatalogSchema.safeParse(await catalogRes.json());
        if (catalog.success) {
          const idx = catalog.data.path.findIndex((s) => s.id === sceneId);
          const next = idx >= 0 ? catalog.data.path[idx + 1] : null;
          setNextSceneId(next?.id ?? null);
        }
      }
      const opening: ConvoBubble[] = [];
      const charTl =
        parsed.data.opening?.character?.tl?.trim() ||
        parsed.data.pending_tl?.trim() ||
        '';
      const charAr = parsed.data.opening?.character?.ar?.trim() || '';
      if (charTl) {
        opening.push({
          id: 'open_tl',
          role: 'character',
          text: charTl,
          meaning: charAr || undefined,
        });
      }
      const introEg =
        parsed.data.opening?.intro_eg?.trim() ||
        parsed.data.opening?.character?.coach_eg?.trim() ||
        '';
      if (introEg) {
        opening.push({ id: 'open_eg', role: 'coach', text: introEg });
      }
      streamRef.current = { bubbles: opening, streamId: null };
      setBubbles(opening);
      if (charTl) {
        void playTalkTts({
          text: charTl,
          lang: 'pt',
          voice: castVoice(parsed.data.character_id),
        });
      }
    } catch {
      setError(t('talk.loadError'));
    }
  }, [sceneId, t]);

  useEffect(() => {
    void boot();
    return () => stopTalkTts();
  }, [boot]);

  async function sendText(
    text: string,
    opts?: { arabic?: boolean; viaVoice?: boolean },
  ) {
    if (!sessionId || busy) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    stopTalkTts();
    setBusy(true);
    const learner: ConvoBubble = {
      id: `u_${Date.now()}`,
      role: 'learner',
      text: trimmed,
    };
    streamRef.current = {
      bubbles: [...streamRef.current.bubbles, learner],
      streamId: null,
    };
    setBubbles(streamRef.current.bubbles);

    const turn = await streamConvoTurn(
      {
        session_id: sessionId,
        text: trimmed,
        via_voice: Boolean(opts?.viaVoice),
      },
      (raw) => {
        streamRef.current = reduceConvoEvent(streamRef.current, raw);
        setBubbles([...streamRef.current.bubbles]);
        if (!raw || typeof raw !== 'object') return;
        const ev = raw as {
          type?: string;
          id?: string;
          eg?: string;
          end_tips_eg?: string[];
          scene_mission?: unknown;
          hint_words?: string;
        };
        if (ev.scene_mission) {
          const parsed = SceneMissionSchema.safeParse(ev.scene_mission);
          if (parsed.success) setMission(parsed.data);
        }
        if (ev.type === 'coach' && ev.id === 'scene_done') {
          const learners = streamRef.current.bubbles.filter(
            (b) => b.role === 'learner' && b.text.trim(),
          );
          setResult({
            alone: learners.length,
            assisted: 0,
            key_phrases: learners.map((b) => b.text.trim()).slice(-8),
            corrections: [],
            summary_eg: ev.eg ?? '',
            end_tips_eg: ev.end_tips_eg,
          });
        }
      },
    );
    if (turn === 'error') setError(t('talk.loadError'));
    const lastChar = [...streamRef.current.bubbles]
      .reverse()
      .find((b) => b.role === 'character' && b.text.trim());
    if (lastChar) {
      void playTalkTts({
        text: lastChar.text,
        lang: 'pt',
        voice: castVoice(characterId),
      });
    }
    setBusy(false);
    requestAnimationFrame(() =>
      scrollRef.current?.scrollToEnd({ animated: true }),
    );
  }

  async function toggleMeaning(tl: string, known?: string) {
    setOpenMeanings((prev) => {
      const opening = !prev[tl];
      if (opening && !translations[tl] && !known) {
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
      if (known) {
        setTranslations((cur) => (cur[tl] ? cur : { ...cur, [tl]: known }));
      }
      return { ...prev, [tl]: opening };
    });
  }

  function report(text: string) {
    Alert.alert(t('common.reportReply'), undefined, [
      { text: t('settings.deleteConfirmNo'), style: 'cancel' },
      {
        text: t('common.reportReply'),
        onPress: () => {
          void reportAiReply({
            messageText: text,
            surface: 'roleplay',
            sessionId: sessionId ?? undefined,
            note: t('common.reportReason'),
          }).then((ok) =>
            Alert.alert(ok ? t('common.reportSent') : t('common.reportFailed')),
          );
        },
      },
    ]);
  }

  const lastCharacter = [...bubbles]
    .reverse()
    .find((b) => b.role === 'character' && b.text.trim());

  if (error && !sessionId) {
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
        <Text style={[{ color: tokens.attention }, uiFont()]}>{error}</Text>
        <Pressable
          onPress={() => void boot()}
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
    return (
      <View style={{ flex: 1, backgroundColor: tokens.paper }}>
        <ScreenLoading label={t('talk.preparingCall')} />
        <LimitSheet
          hit={limitHit}
          onLater={() => {
            setLimitHit(null);
            router.replace('/roleplay');
          }}
        />
      </View>
    );
  }

  if (result) {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: tokens.paper }}
        contentContainerStyle={{ padding: 16, gap: 12 }}
      >
        <View
          style={{
            backgroundColor: tokens.card,
            borderRadius: 20,
            padding: 16,
            gap: 10,
          }}
        >
          <Text style={[{ fontSize: 20, color: tokens.primary }, uiFont('bold')]}>
            {t('talk.resultDone')}
          </Text>
          <Text style={[{ color: tokens.ink }, uiFont()]}>
            {t('talk.aloneCount', { count: formatCount(result.alone) })}
            {' · '}
            {t('talk.assistedCount', { count: formatCount(result.assisted) })}
          </Text>
          {result.key_phrases.length ? (
            <View style={{ gap: 4 }}>
              <Text style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}>
                {t('talk.phrasesSaid')}
              </Text>
              {result.key_phrases.map((p) => (
                <Text key={p} style={[{ color: tokens.primary }, latinFont]}>
                  {p}
                </Text>
              ))}
            </View>
          ) : null}
          <TalkLine text={result.summary_eg} />
          {result.end_tips_eg?.map((tip) => (
            <View
              key={tip}
              style={{
                backgroundColor: tokens.panel,
                borderRadius: 12,
                padding: 10,
              }}
            >
              <TalkLine text={tip} />
            </View>
          ))}
          {nextSceneId ? (
            <Pressable
              onPress={() =>
                router.replace({
                  pathname: '/roleplay/[id]',
                  params: { id: nextSceneId },
                })
              }
              style={{
                minHeight: 44,
                borderRadius: 16,
                backgroundColor: tokens.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={[{ color: tokens.paper }, uiFont('semibold')]}>
                {t('talk.nextScene')}
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => router.replace('/roleplay')}
            style={{
              minHeight: 44,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: tokens.line,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={[{ color: tokens.primary }, uiFont('semibold')]}>
              {t('talk.backToList')}
            </Text>
          </Pressable>
          <Pressable onPress={() => void boot()}>
            <Text
              style={[
                { textAlign: 'center', color: tokens.inkMuted, fontSize: 12 },
                uiFont(),
              ]}
            >
              {t('talk.replayCall')}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    );
  }

  const partner = castDisplayName(characterId);
  const doneCount =
    (mission?.done_ids.length ?? 0) + (mission?.skipped_ids?.length ?? 0);
  const total = mission?.goals.length ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: tokens.paper }}>
      <TalkHeader
        title={titleTl || partner}
        subtitle={
          remaining != null
            ? t('talk.remaining', { count: remaining })
            : titleAr || partner
        }
        titleLtr={Boolean(titleTl)}
        onBack={() => {
          stopTalkTts();
          router.replace('/roleplay');
        }}
        backLabel={t('talk.back')}
        right={
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: tokens.primary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={[{ color: tokens.paper }, latinFont]}>
              {(partner || '?').slice(0, 1)}
            </Text>
          </View>
        }
      />

      {mission?.intro_eg ? (
        <Pressable
          onPress={() => setMissionOpen((v) => !v)}
          style={{
            marginHorizontal: 12,
            marginTop: 8,
            borderRadius: 16,
            backgroundColor: tokens.panel,
            padding: 10,
            gap: 6,
          }}
        >
          <TalkLine text={mission.intro_eg} />
          <Text style={[{ fontSize: 13, color: tokens.inkMuted }, uiFont()]}>
            {t('talk.missionProgress', {
              done: formatCount(doneCount),
              total: formatCount(total),
            })}
          </Text>
          {missionOpen
            ? mission.goals.map((g) => {
                const done = mission.done_ids.includes(g.id);
                return (
                  <View
                    key={g.id}
                    style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}
                  >
                    <Text
                      style={[
                        {
                          fontSize: 13,
                          color: done ? tokens.inkMuted : tokens.ink,
                        },
                        uiFont(),
                      ]}
                    >
                      {done ? '✓' : '•'}
                    </Text>
                    <View style={{ flex: 1 }}>
                      <TalkLine text={g.label_eg} />
                    </View>
                  </View>
                );
              })
            : null}
        </Pressable>
      ) : null}

      <ScrollView
        ref={scrollRef as never}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, gap: 10 }}
        onContentSizeChange={() =>
          scrollRef.current?.scrollToEnd({ animated: true })
        }
      >
        {bubbles.map((b) => {
          if (b.role === 'learner') {
            return (
              <View
                key={b.id}
                style={{
                  alignSelf: 'flex-end',
                  maxWidth: '85%',
                  backgroundColor: tokens.primary,
                  borderRadius: 20,
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                }}
              >
                <TalkLine text={b.text} color={tokens.paper} />
              </View>
            );
          }
          if (b.role === 'coach') {
            return (
              <View
                key={b.id}
                style={{
                  backgroundColor: tokens.attentionBg,
                  borderRadius: 16,
                  padding: 12,
                }}
              >
                <TalkLine text={b.text} />
              </View>
            );
          }
          const meaning =
            (openMeanings[b.text] && (translations[b.text] || b.meaning)) ||
            null;
          return (
            <Pressable
              key={b.id}
              onLongPress={b.text.trim() ? () => report(b.text) : undefined}
              style={{
                alignSelf: 'flex-start',
                maxWidth: '92%',
                backgroundColor: tokens.card,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: tokens.line,
                padding: 12,
                gap: 8,
              }}
            >
              <Text style={[{ fontSize: 12, color: tokens.inkMuted }, latinFont]}>
                {partner}
              </Text>
              <Text style={[{ fontSize: 17, color: tokens.ink }, latinFont]}>
                {b.text || (b.streaming ? '…' : '')}
              </Text>
              {meaning ? (
                <Text style={[{ fontSize: 13, color: tokens.inkMuted }, uiFont()]}>
                  {meaning}
                </Text>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Pressable
                  onPress={() =>
                    void playTalkTts({
                      text: b.text,
                      lang: 'pt',
                      voice: castVoice(characterId),
                    })
                  }
                >
                  <Icon name="volume_up" size={20} color={tokens.primary} />
                </Pressable>
                <Pressable
                  onPress={() => void toggleMeaning(b.text, b.meaning)}
                >
                  <Text style={[{ color: tokens.primary, fontSize: 13 }, uiFont()]}>
                    {t('talk.meaning')}
                  </Text>
                </Pressable>
              </View>
            </Pressable>
          );
        })}
        {busy ? (
          <Text
            style={[
              { textAlign: 'center', color: tokens.inkMuted, fontSize: 13 },
              uiFont(),
            ]}
          >
            {t('talk.streaming')}
          </Text>
        ) : null}
        {error ? (
          <Text style={[{ textAlign: 'center', color: tokens.attention }, uiFont()]}>
            {error}
          </Text>
        ) : null}
      </ScrollView>

      <TalkComposer
        layout="voice"
        busy={busy}
        fillText={fillText}
        onFillConsumed={() => setFillText(null)}
        onSend={(text, meta) =>
          void sendText(text, { viaVoice: meta.via === 'voice' })
        }
        onArabicSend={(text) => void sendText(text, { arabic: true })}
        onHint={
          mission?.hint_words
            ? () => setFillText(mission.hint_words ?? null)
            : undefined
        }
        survival={{
          onRepeat: () => {
            if (lastCharacter) {
              void playTalkTts({
                text: lastCharacter.text,
                lang: 'pt',
                voice: castVoice(characterId),
              });
            }
          },
          onSlow: () => {
            if (lastCharacter) {
              void playTalkTts({
                text: lastCharacter.text,
                lang: 'pt',
                rate: 0.7,
                voice: castVoice(characterId),
              });
            }
          },
          onMiss: () => {
            if (lastCharacter) {
              void playTalkTts({
                text: lastCharacter.text,
                lang: 'pt',
                voice: castVoice(characterId),
              });
            }
          },
        }}
        sttLanguage="pt-PT"
      />
      <LimitSheet hit={limitHit} onLater={() => setLimitHit(null)} />
    </View>
  );
}
