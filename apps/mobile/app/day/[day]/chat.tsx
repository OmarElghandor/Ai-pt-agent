import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  LessonPlayResponseSchema,
  tokens,
  type LessonPlayResponse,
} from '@a-z-talkie/shared';
import { apiFetch } from '../../../src/lib/api';
import { LessonChatSession } from '../../../src/lesson/LessonChatSession';
import { postProgressEvent } from '../../../src/lesson/progress';
import { ScreenLoading } from '../../../src/ui/ScreenLoading';
import { clientErrorMessage } from '../../../src/lib/errors';

export default function DayChatScreen() {
  const { day: dayRaw } = useLocalSearchParams<{ day: string }>();
  const day = Number(dayRaw);
  const { t } = useTranslation();
  const [payload, setPayload] = useState<LessonPlayResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!Number.isInteger(day) || day < 1) {
      setError(t('lesson.loadError'));
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/v2/lessons/${day}/play`);
      if (!res.ok) {
        setError(clientErrorMessage(`play_${res.status}`, { status: res.status }));
        setPayload(null);
        return;
      }
      const raw = await res.json();
      const parsed = LessonPlayResponseSchema.safeParse(raw);
      if (!parsed.success) throw new Error('play_shape');
      setPayload(parsed.data);

      const steps = parsed.data.chat_steps ?? [];
      void postProgressEvent({
        kind: 'lesson_opened',
        day,
        target_lang: parsed.data.target_lang,
        lesson_version: parsed.data.version,
        steps: steps.map((s) => ({ id: s.id, present: true })),
      });
    } catch (err) {
      setError(clientErrorMessage(err));
      setPayload(null);
    } finally {
      setLoading(false);
    }
  }, [day, t]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return <ScreenLoading />;
  }

  if (error || !payload) {
    return (
      <View style={styles.centered}>
        <Text style={styles.error}>{error ?? t('lesson.loadError')}</Text>
        <Pressable onPress={() => void load()} style={styles.retry}>
          <Text style={styles.retryText}>{t('lesson.retry')}</Text>
        </Pressable>
      </View>
    );
  }

  return <LessonChatSession payload={payload} />;
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.paper,
    gap: 12,
    padding: 24,
  },
  error: { fontSize: 16, color: tokens.ink, textAlign: 'center' },
  retry: {
    backgroundColor: tokens.primaryTint,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryText: { color: tokens.primary, fontWeight: '700' },
});
