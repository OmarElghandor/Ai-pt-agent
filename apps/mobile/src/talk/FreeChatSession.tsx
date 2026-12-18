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
import {
  ChatStartResponseSchema,
  tokens,
  type ChatMode,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { reportAiReply } from '../lib/reportAiReply';
import { MicBar } from '../practice/MicBar';
import { streamChatTurn } from './streamChatTurn';

type Bubble = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  streaming?: boolean;
};

function bid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

export function FreeChatSession({
  mode,
  bankTopicId,
}: {
  mode: ChatMode;
  bankTopicId?: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [showMic, setShowMic] = useState(true);
  const [meanings, setMeanings] = useState<Record<string, string>>({});
  const scrollRef = useRef<ScrollView>(null);
  const asstIdRef = useRef<string | null>(null);

  const boot = useCallback(async () => {
    setBootError(null);
    try {
      const body: Record<string, unknown> = { mode };
      if (mode === 'custom' && bankTopicId) {
        body.fresh = true;
        body.bank_topic_id = bankTopicId;
      }
      if (mode === 'free') body.fresh = true;
      const res = await apiFetch('/api/v2/chat/start', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`start_${res.status}`);
      const parsed = ChatStartResponseSchema.safeParse(await res.json());
      if (!parsed.success) throw new Error('start_shape');
      setSessionId(parsed.data.session_id);
      setBubbles(
        (parsed.data.messages ?? []).map((m, i) => ({
          id: `m_${i}`,
          role: m.role,
          text: m.text,
        })),
      );
    } catch {
      setBootError(t('talk.loadError'));
    }
  }, [mode, bankTopicId, t]);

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
    setStatus(null);
    const userId = bid('u');
    const asstId = bid('a');
    asstIdRef.current = asstId;
    setBubbles((prev) => [
      ...prev,
      { id: userId, role: 'user', text: trimmed },
      { id: asstId, role: 'assistant', text: '', streaming: true },
    ]);

    const result = await streamChatTurn(
      { session_id: sessionId, text: trimmed },
      {
        onStatus: (m) => setStatus(m),
        onMeaning: (tl, ar) =>
          setMeanings((prev) => (prev[tl] ? prev : { ...prev, [tl]: ar })),
        onDelta: (chunk) => {
          setStatus(null);
          setBubbles((prev) =>
            prev.map((b) =>
              b.id === asstId
                ? { ...b, text: b.text + chunk, streaming: true }
                : b,
            ),
          );
        },
        onDone: (ev) => {
          setStatus(null);
          setBubbles((prev) =>
            prev.map((b) =>
              b.id === asstId
                ? { ...b, text: ev.reply || b.text, streaming: false }
                : b,
            ),
          );
        },
        onError: () => {
          setBubbles((prev) => prev.filter((b) => b.id !== asstId));
          setBootError(t('talk.loadError'));
        },
      },
    );

    if (result === 'cap') {
      setBubbles((prev) =>
        prev.filter((b) => b.id !== asstId && b.id !== userId),
      );
      setBootError(t('talk.dailyCap'));
    }
    setBusy(false);
    requestAnimationFrame(() =>
      scrollRef.current?.scrollToEnd({ animated: true }),
    );
  }

  if (bootError && !sessionId) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{bootError}</Text>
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
              b.role === 'assistant' && b.text.trim()
                ? () => {
                    Alert.alert(t('common.reportReply'), undefined, [
                      { text: t('settings.deleteConfirmNo'), style: 'cancel' },
                      {
                        text: t('common.reportReply'),
                        onPress: () => {
                          void reportAiReply({
                            messageText: b.text,
                            surface: 'chat',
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
              b.role === 'user' ? styles.userBubble : styles.asstBubble,
            ]}
          >
            <Text style={styles.role}>
              {b.role === 'user' ? t('talk.you') : 'Nour'}
            </Text>
            <Text style={styles.bubbleText}>
              {b.text || (b.streaming ? '…' : '')}
            </Text>
            {b.role === 'assistant' && meanings[b.text] ? (
              <Text style={styles.meaning}>{meanings[b.text]}</Text>
            ) : null}
          </Pressable>
        ))}
        {status ? <Text style={styles.meta}>{status}</Text> : null}
        {bootError ? <Text style={styles.error}>{bootError}</Text> : null}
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
        <Pressable onPress={() => router.back()} style={styles.back}>
          <Text style={styles.backText}>{t('talk.back')}</Text>
        </Pressable>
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
    backgroundColor: tokens.paper,
  },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, gap: 10, paddingBottom: 24 },
  bubble: { borderRadius: 14, padding: 12, maxWidth: '92%' },
  userBubble: {
    alignSelf: 'flex-end',
    backgroundColor: tokens.primaryTint,
  },
  asstBubble: {
    alignSelf: 'flex-start',
    backgroundColor: tokens.panel,
  },
  role: { fontSize: 11, color: tokens.inkMuted, marginBottom: 4 },
  bubbleText: { fontSize: 16, color: tokens.ink, lineHeight: 22 },
  meaning: { marginTop: 6, fontSize: 13, color: tokens.inkMuted },
  meta: { fontSize: 13, color: tokens.inkMuted, textAlign: 'center' },
  error: { fontSize: 14, color: tokens.attention, textAlign: 'center' },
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
  back: { alignItems: 'center', paddingVertical: 4 },
  backText: { color: tokens.primary, fontWeight: '600' },
});
