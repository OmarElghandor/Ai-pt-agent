import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { tokens, type DailyReviewHome } from '@a-z-talkie/shared';
import { formatCount } from '../lib/formatLocale';

function statusLabel(
  status: 'done' | 'ready' | 'locked',
  t: (k: string) => string,
): string {
  if (status === 'done') return t('home.sessionDone');
  if (status === 'ready') return t('home.sessionReady');
  return t('home.sessionLocked');
}

export function DailySessionsCard({ home }: { home: DailyReviewHome }) {
  const { t } = useTranslation();
  const router = useRouter();

  function openSession(slot: 'morning' | 'evening', status: string) {
    if (status === 'done') return;
    if (status === 'locked') return;
    router.push({
      pathname: '/cards/review',
      params: { session: slot },
    });
  }

  function openWork() {
    const href = home.work_row?.href;
    if (!href) return;
    // Work deck: /cards/deck/work or similar — route by deck_ref.
    router.push({
      pathname: '/cards/deck/[id]',
      params: { id: home.work_row?.deck_ref ?? 'work' },
    });
  }

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{home.title || t('home.todayReview')}</Text>
          {home.level_label ? (
            <Text style={styles.meta}>{home.level_label}</Text>
          ) : null}
        </View>
        {home.streak_extra_mark ? (
          <View style={styles.dots}>
            <View style={styles.dot} />
            <View style={styles.dot} />
          </View>
        ) : home.morning.status === 'done' ? (
          <View style={styles.dot} />
        ) : null}
      </View>

      {home.both_done && home.both_done_line ? (
        <Text style={styles.doneLine}>{home.both_done_line}</Text>
      ) : (
        <View style={styles.rows}>
          <SessionRow
            label={home.morning.label || t('home.morning')}
            status={home.morning.status}
            count={home.morning.count}
            statusText={statusLabel(home.morning.status, t)}
            onPress={() => openSession('morning', home.morning.status)}
          />
          <SessionRow
            label={home.evening.label || t('home.evening')}
            status={home.evening.status}
            count={home.evening.count}
            statusText={statusLabel(home.evening.status, t)}
            onPress={() => openSession('evening', home.evening.status)}
          />
          {home.work_row ? (
            <SessionRow
              label={home.work_row.label || t('home.workRow')}
              status={home.work_row.status}
              count={home.work_row.count}
              statusText={statusLabel(home.work_row.status, t)}
              onPress={openWork}
            />
          ) : null}
        </View>
      )}

      {home.next_line ? <Text style={styles.meta}>{home.next_line}</Text> : null}
      {home.nudge?.message ? (
        <Text style={styles.nudge}>{home.nudge.message}</Text>
      ) : null}
    </View>
  );
}

function SessionRow(props: {
  label: string;
  status: string;
  count: number;
  statusText: string;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const disabled = props.status === 'done' || props.status === 'locked';
  return (
    <Pressable
      onPress={props.onPress}
      disabled={disabled}
      style={[styles.row, disabled && styles.rowDisabled]}
    >
      <View style={{ flex: 1 }}>
        <Text style={styles.rowLabel}>{props.label}</Text>
        <Text style={styles.meta}>
          {t('home.cardsCount', { count: formatCount(props.count) })}
        </Text>
      </View>
      <Text
        style={[
          styles.status,
          props.status === 'ready' && { color: tokens.primary },
          props.status === 'done' && { color: tokens.success },
        ]}
      >
        {props.statusText}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: tokens.card,
    borderColor: tokens.line,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  title: { fontSize: 18, fontWeight: '700', color: tokens.ink },
  meta: { fontSize: 12, color: tokens.inkMuted, marginTop: 2 },
  dots: { flexDirection: 'row', gap: 4, paddingTop: 6 },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: tokens.primary,
  },
  rows: { gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: tokens.primaryTint,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  rowDisabled: { backgroundColor: tokens.panel },
  rowLabel: { fontSize: 15, fontWeight: '600', color: tokens.ink },
  status: { fontSize: 13, color: tokens.inkMuted, fontWeight: '600' },
  doneLine: { fontSize: 15, color: tokens.success, fontWeight: '600' },
  nudge: { fontSize: 13, color: tokens.attention },
});
