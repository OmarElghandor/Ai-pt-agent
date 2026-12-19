import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  tokens,
  type WeekDayDeckSummary,
  type WeeksSummaryBlock,
} from '@a-z-talkie/shared';
import { formatCount } from '../lib/formatLocale';

export function WeekSection({
  weeks,
  currentDay,
  lessonDone,
}: {
  weeks: WeeksSummaryBlock;
  currentDay: number | null;
  lessonDone: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const current = weeks.current_week;
  const progress =
    current != null
      ? weeks.weeks.find((w) => w.number === current.number)
      : null;
  if (!current || !progress) return null;

  const review = weeks.week_review;
  const opensAfter = review?.opens_after_seq ?? review?.opens_after_day;

  function openDay(day: WeekDayDeckSummary) {
    if (day.status === 'locked') return;
    if (day.is_light || day.is_story) {
      router.push({ pathname: '/day/[day]/chat', params: { day: String(day.day) } });
      return;
    }
    // Lesson days: chat is default; deck tile also available via cards.
    router.push({ pathname: '/day/[day]/chat', params: { day: String(day.day) } });
  }

  function openDeck(day: WeekDayDeckSummary) {
    if (day.status === 'locked' || day.is_light) return;
    router.push({
      pathname: '/cards/deck/[id]',
      params: { id: day.deck_id },
    });
  }

  function openWeekReview() {
    if (!review || review.status === 'locked' || !current) return;
    router.push({
      pathname: '/week-review',
      params: {
        week: String(current.number),
        ...(review.status === 'done' ? { repeat: '1' } : {}),
      },
    });
  }

  const diaForLesson = currentDay != null
    ? progress.days.find((d) => d.day === currentDay)?.seq ?? currentDay
    : null;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>
        {t('home.weekMissions', { week: formatCount(current.number) })}
      </Text>
      <Text style={styles.meta}>
        {t('home.weekCounts', {
          studied: formatCount(progress.studied),
          mastered: formatCount(progress.mastered),
        })}
      </Text>
      <Text style={styles.meta}>
        {t('home.wordsTotal', { total: formatCount(progress.total) })}
      </Text>

      <WeekProgressBar
        total={progress.total}
        studied={progress.studied}
        mastered={progress.mastered}
      />

      {currentDay != null ? (
        lessonDone ? (
          <Text style={styles.doneLine}>{t('home.todayLessonDone')}</Text>
        ) : (
          <Pressable
            style={styles.cta}
            onPress={() =>
              router.push({
                pathname: '/day/[day]/chat',
                params: { day: String(currentDay) },
              })
            }
          >
            <Text style={styles.ctaLabel}>
              {t('home.todayLesson', {
                dia: formatCount(diaForLesson ?? currentDay),
              })}
            </Text>
            <Text style={styles.ctaAction}>{t('home.continue')}</Text>
          </Pressable>
        )
      ) : null}

      {review?.status === 'locked' || !review ? (
        <Text style={styles.locked}>
          {opensAfter != null
            ? t('home.weekReviewLocked', { dia: formatCount(opensAfter) })
            : t('home.weekReviewLockedSoon')}
        </Text>
      ) : (
        <Pressable style={styles.cta} onPress={openWeekReview}>
          <Text style={styles.ctaLabel}>
            {t('home.weekReview', { week: formatCount(current.number) })}
          </Text>
          <Text style={styles.ctaAction}>
            {review.status === 'done'
              ? t('home.weekReviewAgain')
              : review.status === 'in_progress'
                ? t('home.weekReviewRound', {
                    round: formatCount(review.rounds_done),
                  })
                : t('home.start')}
          </Text>
        </Pressable>
      )}

      <View style={styles.tiles}>
        {progress.days.map((day) => (
          <DayTile
            key={day.day}
            day={day}
            onOpenLesson={() => openDay(day)}
            onOpenDeck={() => openDeck(day)}
          />
        ))}
      </View>

      {weeks.next_week ? (
        <Text style={styles.locked}>
          {t('home.nextWeekLocked', {
            week: formatCount(weeks.next_week.number),
            dia: formatCount(weeks.next_week.opens_after_seq),
          })}
        </Text>
      ) : null}

      {weeks.weeks
        .filter((w) => w.number !== current.number)
        .map((w) => (
          <Text key={w.number} style={styles.past}>
            {t('home.pastWeek', { week: formatCount(w.number) })}
            {' · '}
            {t('home.weekCounts', {
              studied: formatCount(w.studied),
              mastered: formatCount(w.mastered),
            })}
          </Text>
        ))}
    </View>
  );
}

function DayTile({
  day,
  onOpenLesson,
  onOpenDeck,
}: {
  day: WeekDayDeckSummary;
  onOpenLesson: () => void;
  onOpenDeck: () => void;
}) {
  const { t } = useTranslation();
  const locked = day.status === 'locked';
  return (
    <Pressable
      style={[styles.tile, locked && styles.tileLocked]}
      disabled={locked}
      onPress={onOpenLesson}
      onLongPress={locked || day.is_light ? undefined : onOpenDeck}
    >
      <Text style={styles.tileDia}>
        {day.is_light || day.is_story
          ? t('home.lightDay')
          : t('home.dia', { n: formatCount(day.seq) })}
      </Text>
      <Text style={styles.tileTitle} numberOfLines={1}>
        {day.title_tl || day.title_ar}
      </Text>
      <Text style={styles.tileMeta} numberOfLines={1}>
        {day.title_ar}
      </Text>
      {!day.is_light ? (
        <Text style={styles.tileMeta}>
          {formatCount(day.deck_studied)}/{formatCount(day.deck_total)}
        </Text>
      ) : null}
      {!locked && !day.is_light ? (
        <Pressable onPress={onOpenDeck} hitSlop={8}>
          <Text style={styles.deckLink}>{t('home.deckOpen')}</Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

function WeekProgressBar({
  total,
  studied,
  mastered,
}: {
  total: number;
  studied: number;
  mastered: number;
}) {
  const t = Math.max(total, 1);
  const studiedPct = Math.min(100, (studied / t) * 100);
  const masteredPct = Math.min(100, (mastered / t) * 100);
  return (
    <View style={styles.barTrack}>
      <View style={[styles.barStudied, { width: `${studiedPct}%` }]} />
      <View style={[styles.barMastered, { width: `${masteredPct}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: tokens.card,
    borderColor: tokens.line,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 10,
  },
  title: { fontSize: 16, fontWeight: '700', color: tokens.ink },
  meta: { fontSize: 12, color: tokens.inkMuted },
  barTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: tokens.nested,
    overflow: 'hidden',
    marginVertical: 4,
  },
  barStudied: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: tokens.primaryTint,
  },
  barMastered: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: tokens.primary,
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: tokens.primaryTint,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  ctaLabel: { fontSize: 14, fontWeight: '600', color: tokens.ink, flex: 1 },
  ctaAction: { fontSize: 13, fontWeight: '600', color: tokens.primary },
  doneLine: { fontSize: 14, color: tokens.success, fontWeight: '600' },
  locked: {
    fontSize: 14,
    color: tokens.inkMuted,
    backgroundColor: tokens.panel,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  tile: {
    width: '47%',
    backgroundColor: tokens.panel,
    borderRadius: 12,
    padding: 10,
    gap: 2,
  },
  tileLocked: { opacity: 0.45 },
  tileDia: { fontSize: 12, fontWeight: '700', color: tokens.primary },
  tileTitle: { fontSize: 14, fontWeight: '600', color: tokens.ink },
  tileMeta: { fontSize: 11, color: tokens.inkMuted },
  deckLink: { fontSize: 12, color: tokens.primary, fontWeight: '600', marginTop: 4 },
  past: { fontSize: 12, color: tokens.meta },
});
