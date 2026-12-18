import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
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

export function CustomTopics() {
  const { t } = useTranslation();
  const router = useRouter();
  const [data, setData] = useState<ChatLessonTopicsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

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

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={tokens.primary} />
        <Text style={styles.meta}>{t('talk.loading')}</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
        <Pressable onPress={() => void load()} style={styles.btn}>
          <Text style={styles.btnText}>{t('talk.retry')}</Text>
        </Pressable>
      </View>
    );
  }

  const topics = data?.topics ?? [];
  if (!topics.length) {
    return (
      <View style={styles.center}>
        <Text style={styles.meta}>{t('talk.emptyTopics')}</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>{t('talk.pickTopic')}</Text>
      {topics.map((topic) => (
        <Pressable
          key={topic.id}
          style={styles.row}
          onPress={() =>
            router.push({
              pathname: '/talk/custom/[id]',
              params: { id: topic.id },
            })
          }
        >
          <Text style={styles.rowText}>{topic.topic_eg}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    padding: 24,
    backgroundColor: tokens.paper,
  },
  content: { padding: 20, gap: 10, backgroundColor: tokens.paper },
  title: { fontSize: 20, fontWeight: '800', color: tokens.ink, marginBottom: 8 },
  row: {
    backgroundColor: tokens.primaryTint,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  rowText: { fontSize: 16, fontWeight: '600', color: tokens.ink },
  meta: { fontSize: 14, color: tokens.inkMuted },
  error: { color: tokens.attention },
  btn: {
    backgroundColor: tokens.primary,
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  btnText: { color: tokens.paper, fontWeight: '700' },
});
