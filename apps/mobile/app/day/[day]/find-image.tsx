import { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  buildFindImageRounds,
  type FindImageRound,
  type LessonPlayResponse,
} from '@a-z-talkie/shared';
import { ScreenLoading } from '../../../src/ui/ScreenLoading';
import { PagesShell } from '../../../src/lesson/PagesShell';
import { FindImageGame } from '../../../src/lesson/FindImageGame';
import { fetchLessonPlay } from '../../../src/lesson/loadPlay';
import { asPack } from '../../../src/lesson/pack';
import { markStepDone } from '../../../src/lesson/progress';

export default function DayFindImageScreen() {
  const { day: dayRaw } = useLocalSearchParams<{ day: string }>();
  const day = Number(dayRaw);
  const { t } = useTranslation();
  const router = useRouter();
  const [payload, setPayload] = useState<LessonPlayResponse | null>(null);
  const [loading, setLoading] = useState(true);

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
  const rounds: FindImageRound[] = buildFindImageRounds(pack.items) ?? [];

  return (
    <PagesShell day={day} title={t('lesson.findImage')}>
      <ScrollView style={{ flex: 1 }}>
        <FindImageGame
          day={day}
          rounds={rounds}
          situationEg={pack.lesson?.situation?.eg}
          onDone={() => {
            markStepDone(day, 'find_image', {}, payload.target_lang);
            router.push({
              pathname: '/day/[day]/questions',
              params: { day: String(day) },
            });
          }}
        />
      </ScrollView>
    </PagesShell>
  );
}
