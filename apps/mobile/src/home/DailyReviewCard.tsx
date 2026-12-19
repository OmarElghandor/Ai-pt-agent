import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { tokens, type DailyReviewHome } from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { formatCount } from '../lib/formatLocale';
import { uiFont } from '../ui/type';
import type { DailySoftLock } from './useHomeData';
import { nativeLearnerHref } from './href';

export function DailyReviewCard({
  home,
  softLock,
}: {
  home: DailyReviewHome;
  softLock: DailySoftLock | null;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const [showSoftLock, setShowSoftLock] = useState(false);
  const [dismissedToast, setDismissedToast] = useState<string | null>(null);
  const toast =
    home.evening_notification &&
    dismissedToast !== home.evening_notification
      ? home.evening_notification
      : null;

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setDismissedToast(toast), 6000);
    return () => clearTimeout(id);
  }, [toast]);

  function openMorning() {
    if (home.morning.status === 'done') return;
    router.push({
      pathname: '/cards/review',
      params: { session: 'morning' },
    });
  }

  function openEvening() {
    if (home.evening.status === 'done') return;
    if (home.evening.status === 'locked') {
      setShowSoftLock(true);
      return;
    }
    router.push({
      pathname: '/cards/review',
      params: { session: 'evening' },
    });
  }

  async function ackAndGo() {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      await apiFetch('/api/v2/daily-review', {
        method: 'POST',
        body: JSON.stringify({ action: 'ack_soft_lock', tz }),
      });
    } catch {
      /* continue anyway */
    }
    setShowSoftLock(false);
    router.push({
      pathname: '/cards/review',
      params: { session: 'evening' },
    });
  }

  function openWork() {
    const href = nativeLearnerHref(home.work_row?.href);
    if (href) {
      router.push(href);
      return;
    }
    if (home.work_row?.deck_ref) {
      router.push({
        pathname: '/cards/deck/[id]',
        params: { id: home.work_row.deck_ref },
      });
    }
  }

  return (
    <View style={styles.card}>
      {toast ? (
        <Text style={[styles.toast, uiFont()]}>{toast}</Text>
      ) : null}

      <View style={styles.header}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.title, uiFont('bold')]}>
            {home.title || t('home.todayReview')}
          </Text>
          {home.level_label ? (
            <Text style={[styles.meta, uiFont()]}>{home.level_label}</Text>
          ) : null}
        </View>
        {home.streak_extra_mark ? (
          <View
            style={styles.dots}
            accessibilityLabel={t('home.twoSessions')}
          >
            <View style={styles.dot} />
            <View style={styles.dot} />
          </View>
        ) : home.morning.status === 'done' ? (
          <View style={styles.dot} accessibilityLabel={t('home.oneSession')} />
        ) : null}
      </View>

      {home.both_done ? (
        <View style={{ gap: 12 }}>
          <View style={{ gap: 4 }}>
            {home.both_done_line ? (
              <Text style={[styles.body, uiFont()]}>{home.both_done_line}</Text>
            ) : null}
            {home.next_line ? (
              <Text style={[styles.meta, uiFont()]}>{home.next_line}</Text>
            ) : null}
          </View>
          {home.work_row ? (
            <View style={styles.row}>
              <Text style={[styles.rowLabel, uiFont()]} numberOfLines={1}>
                {home.work_row.label}
              </Text>
              {home.work_row.status === 'done' ? (
                <Text style={[styles.check, uiFont()]}>✓</Text>
              ) : (
                <Pressable onPress={openWork} style={styles.startBtn}>
                  <Text style={[styles.startText, uiFont('semibold')]}>
                    {t('home.start')}
                  </Text>
                </Pressable>
              )}
            </View>
          ) : null}
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <View style={styles.row}>
            <Text style={[styles.rowLabel, uiFont()]} numberOfLines={1}>
              {home.morning.label}
            </Text>
            {home.morning.status === 'done' ? (
              <Text style={[styles.check, uiFont()]}>✓</Text>
            ) : (
              <Pressable onPress={openMorning} style={styles.startBtn}>
                <Text style={[styles.startText, uiFont('semibold')]}>
                  {t('home.start')}
                </Text>
              </Pressable>
            )}
          </View>
          <View style={styles.row}>
            <Text
              style={[
                styles.rowLabel,
                uiFont(),
                home.evening.status === 'locked' && { color: tokens.inkMuted },
              ]}
              numberOfLines={1}
            >
              {home.evening.label}
            </Text>
            {home.evening.status === 'done' ? (
              <Text style={[styles.check, uiFont()]}>✓</Text>
            ) : home.evening.status === 'ready' ? (
              <Pressable onPress={openEvening} style={styles.startBtn}>
                <Text style={[styles.startText, uiFont('semibold')]}>
                  {t('home.start')}
                </Text>
              </Pressable>
            ) : (
              <Pressable onPress={openEvening} style={styles.lockBtn}>
                <Text style={[styles.lockText, uiFont()]}>
                  {home.evening.unlock_hour != null
                    ? formatCount(home.evening.unlock_hour)
                    : '…'}
                </Text>
              </Pressable>
            )}
          </View>
          {home.work_row ? (
            <View style={styles.row}>
              <Text style={[styles.rowLabel, uiFont()]} numberOfLines={1}>
                {home.work_row.label}
              </Text>
              {home.work_row.status === 'done' ? (
                <Text style={[styles.check, uiFont()]}>✓</Text>
              ) : (
                <Pressable onPress={openWork} style={styles.startBtn}>
                  <Text style={[styles.startText, uiFont('semibold')]}>
                    {t('home.start')}
                  </Text>
                </Pressable>
              )}
            </View>
          ) : null}
        </View>
      )}

      {!home.both_done ? (
        <Text style={[styles.quiet, uiFont()]}>{home.quiet_line}</Text>
      ) : null}

      {home.nudge?.message ? (
        <Text style={[styles.nudge, uiFont()]}>{home.nudge.message}</Text>
      ) : null}

      {showSoftLock && softLock ? (
        <View style={styles.overlay}>
          <View style={styles.dialog}>
            <Text style={[styles.body, uiFont()]}>{softLock.message}</Text>
            <View style={styles.dialogRow}>
              <Pressable
                onPress={() => void ackAndGo()}
                style={[styles.startBtn, { flex: 1, alignItems: 'center' }]}
              >
                <Text style={[styles.startText, uiFont('semibold')]}>
                  {softLock.continue_label}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setShowSoftLock(false)}
                style={[styles.lockBtn, { flex: 1, alignItems: 'center' }]}
              >
                <Text style={[styles.lockText, uiFont()]}>
                  {softLock.wait_label}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'relative',
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.card,
    padding: 16,
  },
  toast: {
    borderRadius: 12,
    backgroundColor: tokens.primaryTint,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: tokens.primary,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { fontSize: 18, color: tokens.ink },
  meta: { fontSize: 12, color: tokens.inkMuted, marginTop: 2 },
  dots: { flexDirection: 'row', gap: 4 },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: tokens.primary,
  },
  body: { fontSize: 14, color: tokens.ink },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowLabel: { flex: 1, fontSize: 14, color: tokens.ink },
  check: { fontSize: 14, color: tokens.primary },
  startBtn: {
    borderRadius: 12,
    backgroundColor: tokens.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  startText: { fontSize: 14, color: tokens.paper },
  lockBtn: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.line,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  lockText: { fontSize: 14, color: tokens.inkMuted },
  quiet: { fontSize: 12, color: tokens.inkMuted },
  nudge: {
    borderRadius: 12,
    backgroundColor: tokens.nested,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: tokens.ink,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 20,
    justifyContent: 'flex-end',
    borderRadius: 16,
    backgroundColor: tokens.overlayScrim,
    padding: 12,
  },
  dialog: {
    gap: 12,
    borderRadius: 12,
    backgroundColor: tokens.card,
    padding: 16,
  },
  dialogRow: { flexDirection: 'row', gap: 8 },
});
