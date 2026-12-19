import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { pickVariant, tokens } from '@a-z-talkie/shared';
import { formatCount } from '../lib/formatLocale';
import { latinFont, uiFont } from '../ui/type';
import { CoachMessage } from './CoachMessage';

export function RoundEndCard({
  round,
  count,
  nextRound,
  minutes = 5,
  onContinue,
  onStop,
}: {
  round: number;
  count: number;
  nextRound?: number;
  minutes?: number;
  onContinue: () => void;
  onStop: () => void;
}) {
  const title = pickVariant('round_end_title', round, {
    n: round,
    count,
  }).replace(String(count), formatCount(count));
  const cta =
    nextRound != null
      ? pickVariant('round_end_cta', round, {
          next: nextRound,
          minutes,
        })
          .replace(String(nextRound), formatCount(nextRound))
          .replace(String(minutes), formatCount(minutes))
      : null;
  const stop = pickVariant('round_end_stop', round);

  return (
    <CoachMessage>
      <View style={styles.card}>
        <Text style={[styles.title, uiFont('bold')]}>{title}</Text>
        {cta && nextRound != null ? (
          <Pressable onPress={onContinue} style={styles.primary}>
            <Text style={[styles.primaryText, uiFont('bold')]}>{cta}</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={onStop} style={styles.secondary}>
          <Text style={[styles.secondaryText, uiFont('semibold')]}>{stop}</Text>
        </Pressable>
      </View>
    </CoachMessage>
  );
}

export function SessionEndCard({
  lessons,
  weekCountsBefore,
  weekCountsAfter,
}: {
  lessons: Array<{ title: string; subtitle?: string; status: string }>;
  weekCountsBefore?: { studied: number; mastered: number; total: number } | null;
  weekCountsAfter?: { studied: number; mastered: number; total: number } | null;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const title = pickVariant('session_end_title', 0);
  const sub = pickVariant('session_end_sub', 0);
  const before = weekCountsBefore;
  const after = weekCountsAfter ?? weekCountsBefore;

  return (
    <CoachMessage>
      <View style={styles.card}>
        <View style={styles.center}>
          <View style={styles.check}>
            <Text style={styles.checkMark}>✓</Text>
          </View>
          <Text style={[styles.titleLg, uiFont('bold')]}>{title}</Text>
          <Text style={[styles.sub, uiFont()]}>{sub}</Text>
          {before && after ? (
            <Text style={[styles.counts, uiFont('semibold')]}>
              {t('practice.weekCounts', {
                beforeStudied: formatCount(before.studied),
                afterStudied: formatCount(after.studied),
                beforeMastered: formatCount(before.mastered),
                afterMastered: formatCount(after.mastered),
              })}
            </Text>
          ) : null}
        </View>
        <View style={styles.list}>
          {lessons.map((row) => (
            <View key={row.title} style={styles.lesson}>
              <View style={styles.lessonText}>
                <Text style={[styles.lessonTitle, uiFont('semibold')]} numberOfLines={1}>
                  {row.title}
                </Text>
                {row.subtitle ? (
                  <Text style={[styles.lessonSub, latinFont]} numberOfLines={1}>
                    {row.subtitle}
                  </Text>
                ) : null}
              </View>
              <View style={styles.status}>
                <Text style={[styles.statusText, uiFont('semibold')]}>
                  {row.status}
                </Text>
              </View>
            </View>
          ))}
        </View>
        <Pressable
          onPress={() => router.replace('/(tabs)')}
          style={styles.primary}
        >
          <Text style={[styles.primaryText, uiFont('bold')]}>
            {t('practice.backPath')}
          </Text>
        </Pressable>
      </View>
    </CoachMessage>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    gap: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.paper,
    padding: 20,
  },
  title: { fontSize: 18, color: tokens.ink },
  titleLg: { fontSize: 20, color: tokens.ink, textAlign: 'center' },
  sub: { fontSize: 14, color: tokens.inkMuted, textAlign: 'center' },
  counts: { fontSize: 14, color: tokens.primary, textAlign: 'center' },
  primary: {
    minHeight: 48,
    borderRadius: 8,
    backgroundColor: tokens.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { fontSize: 14, color: tokens.paper },
  secondary: {
    minHeight: 44,
    borderRadius: 8,
    backgroundColor: tokens.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { fontSize: 14, color: tokens.ink },
  center: { alignItems: 'center', gap: 8 },
  check: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: tokens.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMark: { fontSize: 28, color: tokens.success },
  list: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.line,
    overflow: 'hidden',
  },
  lesson: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: tokens.panel,
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: tokens.line,
  },
  lessonText: { flex: 1, minWidth: 0 },
  lessonTitle: { fontSize: 14, color: tokens.ink },
  lessonSub: { fontSize: 12, color: tokens.meta },
  status: {
    borderRadius: 999,
    backgroundColor: tokens.panel,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusText: { fontSize: 11, color: tokens.inkMuted },
});
