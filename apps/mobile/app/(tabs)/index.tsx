import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { DailySessionsCard } from '../../src/home/DailySessionsCard';
import { WeekSection } from '../../src/home/WeekSection';
import { useHomeData } from '../../src/home/useHomeData';
import { formatCount } from '../../src/lib/formatLocale';

export default function HomeTab() {
  const { t } = useTranslation();
  const { data, error, loading, reload } = useHomeData();

  if (loading && !data) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={tokens.primary} />
      </View>
    );
  }

  if (error && !data) {
    return (
      <View style={styles.centered}>
        <Text style={styles.error}>{t('home.loadError')}</Text>
        <Pressable onPress={() => void reload()} style={styles.retry}>
          <Text style={styles.retryText}>{t('home.retry')}</Text>
        </Pressable>
      </View>
    );
  }

  if (!data) {
    return (
      <View style={styles.root}>
        <Text style={styles.title}>{t('home.title')}</Text>
        <Text style={styles.empty}>{t('home.empty')}</Text>
      </View>
    );
  }

  const { summary, weeks, daily } = data;
  const lessonDone = Boolean(
    summary.current_day_steps &&
      typeof summary.current_day_steps === 'object' &&
      summary.current_day_steps !== null &&
      'completed' in summary.current_day_steps &&
      (summary.current_day_steps as { completed?: boolean }).completed,
  );

  const emptyWeeks =
    !weeks ||
    !weeks.current_week ||
    weeks.weeks.length === 0;

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.root}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={() => void reload()}
          tintColor={tokens.primary}
        />
      }
    >
      <View style={styles.header}>
        <Text style={styles.greeting}>
          {t('home.greeting', { name: summary.name || '—' })}
        </Text>
        <Text style={styles.streak}>
          {t('home.streak', { count: formatCount(summary.streak.current) })}
        </Text>
      </View>

      {summary.mastery.line_eg ? (
        <Text style={styles.mastery}>{summary.mastery.line_eg}</Text>
      ) : null}

      {daily && !weeks?.replaces_daily ? (
        <DailySessionsCard home={daily} />
      ) : null}

      {emptyWeeks ? (
        <Text style={styles.empty}>{t('home.empty')}</Text>
      ) : weeks ? (
        <WeekSection
          weeks={weeks}
          currentDay={summary.current_day}
          lessonDone={lessonDone}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: tokens.paper },
  root: {
    padding: 20,
    gap: 16,
    paddingBottom: 40,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.paper,
    gap: 12,
    padding: 24,
  },
  header: { gap: 4 },
  greeting: { fontSize: 26, fontWeight: '700', color: tokens.ink },
  streak: { fontSize: 14, color: tokens.primary, fontWeight: '600' },
  mastery: { fontSize: 14, color: tokens.inkMuted },
  title: { fontSize: 28, fontWeight: '700', color: tokens.ink },
  empty: { fontSize: 16, color: tokens.inkMuted, lineHeight: 24 },
  error: { fontSize: 16, color: tokens.ink, textAlign: 'center' },
  retry: {
    backgroundColor: tokens.primaryTint,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryText: { color: tokens.primary, fontWeight: '700' },
});
