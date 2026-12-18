import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ConvoStartResponseSchema, tokens } from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { reportAiReply } from '../lib/reportAiReply';
import { MicBar } from '../practice/MicBar';
import {
  reduceConvoEvent,
  streamConvoTurn,
  type ConvoBubble,
  type ConvoStreamState,
} from './streamConvoTurn';

export function RoleplayCall({ sceneId }: { sceneId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [partner, setPartner] = useState('');
  const [bubbles, setBubbles] = useState<ConvoBubble[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [showMic, setShowMic] = useState(true);
  const streamRef = useRef<ConvoStreamState>({ bubbles: [], streamId: null });
  const scrollRef = useRef<ScrollView>(null);

  const boot = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch('/api/v2/convo/start', {
        method: 'POST',
        body: JSON.stringify({ module: 'free', topic_id: sceneId }),
      });
      if (!res.ok) throw new Error(`start_${res.status}`);
      const parsed = ConvoStartResponseSchema.safeParse(await res.json());
      if (!parsed.success || !parsed.data.session_id) {
        throw new Error('start_shape');
      }
      setSessionId(parsed.data.session_id);
      setPartner(
        parsed.data.title_tl?.trim() ||
          parsed.data.title_ar?.trim() ||
          t('talk.partner'),
      );
      const opening: ConvoBubble[] = [];
      const charTl =
        parsed.data.opening?.character?.tl?.trim() ||
        parsed.data.pending_tl?.trim() ||
        '';
      if (charTl) {
        opening.push({
          id: 'open_tl',
          role: 'character',
          text: charTl,
        });
      }
      const introEg =
        parsed.data.opening?.intro_eg?.trim() ||
        parsed.data.opening?.character?.coach_eg?.trim() ||
        '';
      if (introEg) {
        opening.push({
          id: 'open_eg',
          role: 'coach',
          text: introEg,
        });
      }
      streamRef.current = { bubbles: opening, streamId: null };
      setBubbles(opening);
    } catch {
      setError(t('talk.loadError'));
    }
  }, [sceneId, t]);

  useEffect(() => {
    void boot();
  }, [boot]);

  async function sendText(text: string) {
    if (!sessionId || busy) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    setBusy(true);
    setDraft('');
    setShowMic(true);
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

    const result = await streamConvoTurn(
      {
        session_id: sessionId,
        text: trimmed,
        via_voice: showMic,
      },
      (raw) => {
        streamRef.current = reduceConvoEvent(streamRef.current, raw);
        setBubbles([...streamRef.current.bubbles]);
      },
    );
    if (result === 'error') setError(t('talk.loadError'));
    setBusy(false);
  }

  async function endCall() {
    if (sessionId) {
      await apiFetch('/api/v2/convo/end', {
        method: 'POST',
        body: JSON.stringify({ session_id: sessionId }),
      }).catch(() => {});
    }
    router.back();
  }

  if (error && !sessionId) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
        <Pressable onPress={() => void boot()} style={styles.btn}>
          <Text style={styles.btnText}>{t('talk.retry')}</Text>
        </Pressable>
      </View>
    );
  }

  if (!sessionId) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={tokens.primary} />
        <Text style={styles.meta}>{t('talk.loading')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.partner}>{partner}</Text>
        <Pressable onPress={() => void endCall()}>
          <Text style={styles.end}>{t('talk.endCall')}</Text>
        </Pressable>
      </View>

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        onContentSizeChange={() =>
          scrollRef.current?.scrollToEnd({ animated: true })
        }
      >
        {bubbles.map((b) => (
          <Pressable
            key={b.id}
            onLongPress={
              b.role === 'character' && b.text.trim()
                ? () => {
                    Alert.alert(t('common.reportReply'), undefined, [
                      { text: t('settings.deleteConfirmNo'), style: 'cancel' },
                      {
                        text: t('common.reportReply'),
                        onPress: () => {
                          void reportAiReply({
                            messageText: b.text,
                            surface: 'roleplay',
                            sessionId: sessionId ?? undefined,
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
                  }
                : undefined
            }
            style={[
              styles.bubble,
              b.role === 'learner' && styles.learner,
              b.role === 'character' && styles.character,
              b.role === 'coach' && styles.coach,
            ]}
          >
            <Text style={styles.role}>
              {b.role === 'learner'
                ? t('talk.you')
                : b.role === 'coach'
                  ? t('talk.coach')
                  : partner}
            </Text>
            <Text style={styles.text}>
              {b.text || (b.streaming ? '…' : '')}
            </Text>
          </Pressable>
        ))}
        {busy ? <Text style={styles.meta}>{t('talk.streaming')}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </ScrollView>

      <View style={styles.composer}>
        {showMic ? (
          <MicBar
            disabled={busy}
            onTranscript={(text) => void sendText(text)}
            onError={() => setShowMic(false)}
            onPreferType={() => setShowMic(false)}
          />
        ) : (
          <View style={styles.row}>
            <TextInput
              style={styles.input}
              value={draft}
              onChangeText={setDraft}
              placeholder={t('talk.typePlaceholder')}
              placeholderTextColor={tokens.meta}
              editable={!busy}
              onSubmitEditing={() => void sendText(draft)}
            />
            <Pressable
              disabled={busy || !draft.trim()}
              onPress={() => void sendText(draft)}
              style={styles.send}
            >
              <Text style={styles.btnText}>{t('talk.send')}</Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: tokens.paper },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    padding: 24,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: tokens.line,
  },
  partner: { fontSize: 17, fontWeight: '700', color: tokens.ink },
  end: { color: tokens.attention, fontWeight: '700' },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, gap: 10 },
  bubble: { borderRadius: 14, padding: 12, maxWidth: '92%' },
  learner: { alignSelf: 'flex-end', backgroundColor: tokens.primaryTint },
  character: { alignSelf: 'flex-start', backgroundColor: tokens.panel },
  coach: {
    alignSelf: 'stretch',
    backgroundColor: tokens.attentionBg,
  },
  role: { fontSize: 11, color: tokens.inkMuted, marginBottom: 4 },
  text: { fontSize: 16, color: tokens.ink, lineHeight: 22 },
  meta: { fontSize: 13, color: tokens.inkMuted, textAlign: 'center' },
  error: { color: tokens.attention, textAlign: 'center' },
  composer: {
    borderTopWidth: 1,
    borderTopColor: tokens.line,
    padding: 12,
    gap: 8,
  },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.input,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: tokens.ink,
  },
  send: {
    backgroundColor: tokens.primary,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  btn: {
    backgroundColor: tokens.primary,
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  btnText: { color: tokens.paper, fontWeight: '700' },
});
