import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  tokens,
  type CurrentDayStepsSummary,
  type WeeksSummaryBlock,
} from '@a-z-talkie/shared';
import { formatCount } from '../lib/formatLocale';
import { Icon } from '../ui/Icon';
import { uiFont } from '../ui/type';
import { WeekProgressBar } from './WeekProgressBar';
import { dayChatHref } from './href';

export function WeekMissions({
  weeks,
  currentDay,
  currentDaySteps,
  currentDaySeq = null,
}: {
  weeks: WeeksSummaryBlock;
  currentDay: number | null;
  currentDaySteps: CurrentDayStepsSummary | null;
  currentDaySeq?: number | null;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const current = weeks.current_week;
  const weekProgress =
    current != null
      ? weeks.weeks.find((w) => w.number === current.number)
      : null;
  const [open, setOpen] = useState(false);

  if (!current || !weekProgress) return null;

  const review = weeks.week_review;
  const reviewLocked = !review || review.status === 'locked';
  const diaNum = currentDaySeq ?? currentDay;
  const opensAfterSeq = review?.opens_after_seq ?? review?.opens_after_day ?? null;

  return (
    <View style={styles.card}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        style={styles.toggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text style={[styles.title, uiFont('bold')]}>
            {t('home.weekMissions', { week: formatCount(current.number) })}
          </Text>
          <Text style={[styles.counts, uiFont()]}>
            {t('home.weekCounts', {
              studied: formatCount(weekProgress.studied),
              mastered: formatCount(weekProgress.mastered),
            })}
          </Text>
        </View>
        <Icon
          name={open ? 'expand_less' : 'expand_more'}
          size={24}
          color={tokens.inkMuted}
        />
      </Pressable>

      {open ? (
        <View style={styles.body}>
          <WeekProgressBar
            total={weekProgress.total}
            studied={weekProgress.studied}
            mastered={weekProgress.mastered}
          />

          {currentDay != null && !currentDaySteps?.completed ? (
            <Pressable
              onPress={() => router.push(dayChatHref(currentDay))}
              style={styles.mission}
            >
              <Text style={[styles.missionTitle, uiFont('semibold')]}>
                {t('home.todayLesson', {
                  dia: formatCount(diaNum ?? currentDay),
                })}
              </Text>
              <Text style={[styles.missionCta, uiFont()]}>
                {currentDaySteps?.next_step
                  ? t('home.continue')
                  : t('home.start')}
              </Text>
            </Pressable>
          ) : currentDay != null ? (
            <Text style={[styles.done, uiFont()]}>
              {t('home.todayLessonDone')}
            </Text>
          ) : null}

          {reviewLocked ? (
            <Text style={[styles.locked, uiFont()]}>
              {opensAfterSeq != null
                ? t('home.weekReviewLocked', {
                    dia: formatCount(opensAfterSeq),
                  })
                : t('home.weekReviewLockedSoon')}
            </Text>
          ) : (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/week-review',
                  params: {
                    week: String(current.number),
                    ...(review?.status === 'done' ? { repeat: '1' } : {}),
                  },
                })
              }
              style={styles.mission}
            >
              <Text style={[styles.missionTitle, uiFont('semibold')]}>
                {t('home.weekReview', { week: formatCount(current.number) })}
              </Text>
              <Text style={[styles.missionCta, uiFont()]}>
                {review?.status === 'done'
                  ? t('home.weekReviewAgain')
                  : review?.status === 'in_progress'
                    ? t('home.weekReviewRound', {
                        round: formatCount(review.rounds_done),
                      })
                    : t('home.start')}
              </Text>
            </Pressable>
          )}

          <Pressable
            onPress={() =>
              router.push({ pathname: '/(tabs)/cards', params: { tab: 'levels' } })
            }
          >
            <Text style={[styles.levels, uiFont('semibold')]}>
              {t('home.weekCardsLevels')}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.card,
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  title: { fontSize: 14, color: tokens.ink },
  counts: { fontSize: 11, color: tokens.inkMuted },
  body: {
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: tokens.line,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  mission: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderRadius: 12,
    backgroundColor: tokens.primaryTint,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  missionTitle: { flex: 1, fontSize: 14, color: tokens.ink },
  missionCta: { fontSize: 12, color: tokens.primary },
  done: {
    borderRadius: 12,
    backgroundColor: tokens.paperDeep,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: tokens.success,
  },
  locked: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.paperDeep,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: tokens.inkMuted,
  },
  levels: {
    textAlign: 'center',
    fontSize: 12,
    color: tokens.primary,
  },
});
