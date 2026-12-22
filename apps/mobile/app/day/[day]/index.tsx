import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { ScreenLoading } from '../../../src/ui/ScreenLoading';
import { DayMap } from '../../../src/lesson/DayMap';
import { clientErrorMessage } from '../../../src/lib/errors';
import {
  asDaySteps,
  fetchLessonPlay,
  fetchLessonProgress,
  type DayStepsView,
} from '../../../src/lesson/loadPlay';

export default function DayMapScreen() {
  const { day: dayRaw } = useLocalSearchParams<{ day: string }>();
  const day = Number(dayRaw);
  const { t } = useTranslation();
  const [steps, setSteps] = useState<DayStepsView | null>(null);
  const [doneIds, setDoneIds] = useState<string[]>([]);
  const [nextStepId, setNextStepId] = useState<string | null>(null);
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
      const [play, progress] = await Promise.all([
        fetchLessonPlay(day),
        fetchLessonProgress(day),
      ]);
      setSteps(asDaySteps(play.steps));
      setDoneIds(progress.doneIds);
      setNextStepId(progress.nextStepId);
    } catch (err) {
      setError(clientErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [day, t]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <ScreenLoading />;
  if (error || !steps) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: tokens.paper,
          gap: 12,
        }}
      >
        <Text style={{ color: tokens.ink }}>{t('lesson.loadError')}</Text>
        <Pressable onPress={() => void load()}>
          <Text style={{ color: tokens.primary }}>{t('lesson.retry')}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <DayMap
      day={day}
      steps={steps}
      doneIds={doneIds}
      nextStepId={nextStepId}
    />
  );
}
