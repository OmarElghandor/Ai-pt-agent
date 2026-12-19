import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { tokens, type LessonPlayResponse } from '@a-z-talkie/shared';
import { ScreenLoading } from '../../../src/ui/ScreenLoading';
import { PagesShell } from '../../../src/lesson/PagesShell';
import { DayQuestionCard } from '../../../src/lesson/DayQuestionCard';
import { fetchLessonPlay } from '../../../src/lesson/loadPlay';
import { asPack } from '../../../src/lesson/pack';
import { markLessonFinished, markStepDone } from '../../../src/lesson/progress';

export default function DayQuestionsScreen() {
  const { day: dayRaw } = useLocalSearchParams<{ day: string }>();
  const day = Number(dayRaw);
  const { t } = useTranslation();
  const router = useRouter();
  const [payload, setPayload] = useState<LessonPlayResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [index, setIndex] = useState(0);
  const [answered, setAnswered] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setPayload(await fetchLessonPlay(day));
    } finally {
      setLoading(false);
    }
  }, [day]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <ScreenLoading />;
  if (!payload) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Text>{t('lesson.loadError')}</Text>
      </View>
    );
  }

  const pack = asPack(payload.pack);
  const questions = pack.questions.filter((q) => q.use !== 'practice');
  const question = questions[index];

  return (
    <PagesShell day={day} title={t('lesson.dayQuestions')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, gap: 16 }}
      >
        {question ? (
          <DayQuestionCard
            key={`${question.id}-${index}`}
            day={day}
            question={question}
            items={pack.items}
            index={index}
            total={questions.length}
            onAnswered={() => setAnswered(true)}
          />
        ) : (
          <Text style={{ color: tokens.inkMuted }}>{t('lesson.questionMissing')}</Text>
        )}
        {answered ? (
          <Pressable
            onPress={() => {
              if (index + 1 < questions.length) {
                setIndex((i) => i + 1);
                setAnswered(false);
                return;
              }
              markStepDone(day, 'day_questions', {}, payload.target_lang);
              markLessonFinished(day, payload.target_lang);
              router.replace({
                pathname: '/day/[day]',
                params: { day: String(day) },
              });
            }}
            style={{
              borderRadius: 12,
              backgroundColor: tokens.primary,
              padding: 14,
              alignItems: 'center',
            }}
          >
            <Text style={{ color: tokens.paper, fontWeight: '700' }}>
              {index + 1 < questions.length
                ? t('lesson.advance')
                : t('lesson.endPath')}
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </PagesShell>
  );
}
