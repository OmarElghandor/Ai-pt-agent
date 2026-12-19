import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  ReviewTodayResponseSchema,
  reviewEmptyCopyKeys,
  tokens,
  type ReviewEmptyReason,
  type ReviewSession as ReviewSessionData,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { useSession } from '../lib/auth-client';
import { formatCount } from '../lib/formatLocale';
import { ScreenLoading } from '../ui/ScreenLoading';
import { uiFont } from '../ui/type';
import { ReviewChatShell } from './ReviewChatShell';
import { toReviewSession } from './toSession';

type ReviewRes = ReviewSessionData & {
  empty_reason?: ReviewEmptyReason;
  locked?: boolean;
  opens_after_day?: number | null;
};

export function ReviewSession({
  week,
  repeat = false,
}: {
  week?: number | null;
  repeat?: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { data: auth } = useSession();
  const [data, setData] = useState<ReviewRes | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const url =
        week != null && week > 0
          ? `/api/v2/review/week?week=${week}${repeat ? '&repeat=1' : ''}`
          : '/api/v2/review/today';
      const res = await apiFetch(url, { headers: { 'x-timezone': tz } });
      if (!res.ok) throw new Error(`review_${res.status}`);
      const parsed = ReviewTodayResponseSchema.safeParse(await res.json());
      if (!parsed.success) throw new Error('review_shape');
      setData(toReviewSession(parsed.data) as ReviewRes);
    } catch {
      setError(t('practice.loadErrorNow'));
    }
  }, [week, repeat, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const goHome = () => router.replace('/(tabs)');

  if (error) {
    return (
      <View style={styles.pad}>
        <Text style={[styles.body, uiFont()]}>{t('practice.loadErrorNow')}</Text>
        <Pressable onPress={goHome}>
          <Text style={[styles.link, uiFont()]}>{t('practice.back')}</Text>
        </Pressable>
      </View>
    );
  }

  if (!data) {
    return (
      <ScreenLoading
        label={
          week != null ? t('practice.loadingWeek') : t('practice.loading')
        }
      />
    );
  }

  if (data.locked) {
    return (
      <View style={styles.pad}>
        <Text style={[styles.body, uiFont()]}>
          {data.opens_after_day != null
            ? t('practice.weekLockedAfter', {
                day: formatCount(data.opens_after_day),
              })
            : t('practice.weekLocked')}
        </Text>
        <Pressable onPress={goHome}>
          <Text style={[styles.link, uiFont()]}>{t('practice.back')}</Text>
        </Pressable>
      </View>
    );
  }

  if (data.empty) {
    const keys = reviewEmptyCopyKeys(data.empty_reason, {
      completedDays: data.completed_days ?? [],
      currentDay: data.current_day ?? 1,
    });
    const titleVars = keys.titleVars
      ? {
          day: formatCount(Number(keys.titleVars.day ?? 1)),
        }
      : undefined;
    const hrefDay = keys.ctaDay != null && keys.ctaDay > 0 ? keys.ctaDay : null;
    return (
      <View style={styles.empty}>
        <Text style={[styles.emptyTitle, uiFont()]}>
          {t(keys.titleKey, titleVars)}
        </Text>
        <Text style={[styles.emptyDetail, uiFont()]}>{t(keys.detailKey)}</Text>
        <Pressable
          onPress={() => {
            if (hrefDay != null) {
              router.push({
                pathname: '/day/[day]/chat',
                params: { day: String(hrefDay) },
              });
            } else {
              goHome();
            }
          }}
          style={styles.cta}
        >
          <Text style={[styles.ctaText, uiFont()]}>{t('practice.goLesson')}</Text>
        </Pressable>
      </View>
    );
  }

  if (!data.steps.length) {
    return (
      <View style={styles.pad}>
        <Text style={[styles.body, uiFont()]}>{t('practice.noQuestions')}</Text>
        <Pressable onPress={goHome}>
          <Text style={[styles.link, uiFont()]}>{t('practice.backPath')}</Text>
        </Pressable>
      </View>
    );
  }

  const sessionName = (auth?.user as { name?: string } | undefined)?.name;
  const first = sessionName?.split(' ')[0];
  const learnerName =
    first || data.learner_name || t('practice.learnerFallback');

  return <ReviewChatShell session={data} learnerName={learnerName} />;
}

const styles = StyleSheet.create({
  pad: {
    flex: 1,
    padding: 16,
    gap: 16,
    backgroundColor: tokens.paper,
  },
  body: { fontSize: 16, color: tokens.ink },
  link: { fontSize: 16, color: tokens.primary },
  empty: {
    flex: 1,
    justifyContent: 'center',
    gap: 16,
    padding: 24,
    backgroundColor: tokens.paper,
  },
  emptyTitle: { fontSize: 18, color: tokens.ink },
  emptyDetail: { fontSize: 14, color: tokens.inkMuted },
  cta: {
    borderRadius: 999,
    backgroundColor: tokens.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignItems: 'center',
  },
  ctaText: { color: tokens.paper, fontSize: 16 },
});
