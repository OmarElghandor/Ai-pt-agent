import { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  ChatLessonTopicsResponseSchema,
  tokens,
  type ChatLessonTopicsResponse,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { ScreenLoading } from '../ui/ScreenLoading';
import { uiFont } from '../ui/type';
import { TalkPageHeader } from './TalkHeader';

export function CustomTopics() {
  const { t } = useTranslation();
  const router = useRouter();
  const [data, setData] = useState<ChatLessonTopicsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v2/chat/lesson-topics');
      if (!res.ok) throw new Error(`topics_${res.status}`);
      const parsed = ChatLessonTopicsResponseSchema.safeParse(await res.json());
      if (!parsed.success) throw new Error('topics_shape');
      setData(parsed.data);
    } catch {
      setError(t('talk.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  function openTyped() {
    const text = typed.trim();
    if (!text || busy) return;
    setBusy(true);
    const prefix = t('talk.teachPrefix');
    const q = text.startsWith('علّم') || text.toLowerCase().startsWith('teach')
      ? text
      : `${prefix} ${text}`;
    router.push({
      pathname: '/talk/custom/chat',
      params: { q },
    });
  }

  if (loading) {
    return <ScreenLoading label={t('talk.loading')} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: tokens.paper }}>
      <TalkPageHeader
        title={t('talk.customTitle')}
        subtitle={t('talk.customSubtitle')}
        onBack={() => router.replace('/(tabs)/talk')}
        backLabel={t('talk.back')}
      />
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}
      >
        {error ? (
          <View style={{ gap: 8 }}>
            <Text style={[{ color: tokens.attention }, uiFont()]}>{error}</Text>
            <Pressable onPress={() => void load()}>
              <Text style={[{ color: tokens.primary }, uiFont('semibold')]}>
                {t('talk.retry')}
              </Text>
            </Pressable>
          </View>
        ) : null}
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          {(data?.topics ?? []).map((topic) => (
            <Pressable
              key={topic.id}
              disabled={busy}
              onPress={() =>
                router.push({
                  pathname: '/talk/custom/chat',
                  params: { topic: topic.id },
                })
              }
              style={{
                width: '48%',
                minHeight: 96,
                borderRadius: 20,
                backgroundColor: tokens.card,
                paddingHorizontal: 16,
                paddingVertical: 16,
                justifyContent: 'center',
                shadowColor: tokens.ink,
                shadowOpacity: 0.08,
                shadowRadius: 8,
                shadowOffset: { width: 0, height: 2 },
                elevation: 2,
              }}
            >
              <Text
                style={[{ fontSize: 18, color: tokens.primary }, uiFont('bold')]}
              >
                {topic.topic_eg}
              </Text>
            </Pressable>
          ))}
        </View>
        {!(data?.topics ?? []).length && !error ? (
          <Text style={[{ color: tokens.inkMuted }, uiFont()]}>
            {t('talk.emptyTopics')}
          </Text>
        ) : null}
        <View style={{ gap: 8 }}>
          <Text style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
            {t('talk.teachMe')}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              value={typed}
              onChangeText={setTyped}
              maxLength={100}
              placeholder={t('talk.teachPlaceholder')}
              placeholderTextColor={tokens.meta}
              style={{
                flex: 1,
                borderRadius: 20,
                backgroundColor: tokens.card,
                paddingHorizontal: 16,
                paddingVertical: 12,
                fontSize: 16,
                color: tokens.primary,
              }}
            />
            <Pressable
              disabled={busy || !typed.trim()}
              onPress={openTyped}
              style={{
                borderRadius: 20,
                backgroundColor: tokens.primary,
                paddingHorizontal: 16,
                justifyContent: 'center',
                opacity: busy || !typed.trim() ? 0.5 : 1,
              }}
            >
              <Text style={[{ color: tokens.paper, fontSize: 16 }, uiFont('semibold')]}>
                {t('talk.go')}
              </Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
