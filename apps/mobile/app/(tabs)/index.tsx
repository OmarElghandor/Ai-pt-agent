import { useEffect, useRef } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { isEntitlementActive, tokens } from '@a-z-talkie/shared';
import { useSession } from '../../src/lib/auth-client';
import { BillingIssueBanner } from '../../src/paywall/BillingIssueBanner';
import {
  markTrialEndedPromptSeen,
  shouldPromptTrialEnded,
} from '../../src/paywall/usePaywallState';
import { DailyReviewCard } from '../../src/home/DailyReviewCard';
import { HomeSummaryHeader } from '../../src/home/HomeSummaryHeader';
import { PathRoadmap } from '../../src/home/PathRoadmap';
import { WeekMissions } from '../../src/home/WeekMissions';
import { useHomeData } from '../../src/home/useHomeData';
import { ScreenLoading } from '../../src/ui/ScreenLoading';
import { uiFont } from '../../src/ui/type';

function resolveWeek(
  days: { day: number; week: number; href: string | null; status: string }[],
  currentDay: number | null,
): number {
  const fromCurrent =
    currentDay != null ? days.find((d) => d.day === currentDay)?.week : undefined;
  if (fromCurrent != null) return fromCurrent;
  const unlocked = days.filter((d) => d.status !== 'locked');
  if (!unlocked.length) return days[0]?.week ?? 1;
  return unlocked.reduce((a, b) => (a.day <= b.day ? a : b)).week;
}

export default function HomeTab() {
  const { t } = useTranslation();
  const router = useRouter();
  const { data: session } = useSession();
  const userId = (session?.user as { id?: string } | undefined)?.id;
  const { data, error, loading, reload } = useHomeData();
  const promptedRef = useRef(false);

  const ent = data?.summary.entitlement ?? null;
  const showUpgradeButton = Boolean(
    ent?.paywall_visible && !isEntitlementActive(ent),
  );

  useEffect(() => {
    if (!ent || promptedRef.current) return;
    let cancelled = false;
    void (async () => {
      const should = await shouldPromptTrialEnded(userId, ent);
      if (cancelled || !should || !userId || !ent.expires_at) return;
      promptedRef.current = true;
      await markTrialEndedPromptSeen(userId, ent.expires_at);
      router.push('/paywall');
    })();
    return () => {
      cancelled = true;
    };
  }, [ent, userId, router]);

  if (loading && !data) {
    return <ScreenLoading />;
  }

  if (error && !data) {
    return (
      <View style={styles.centered}>
        <Text style={[styles.error, uiFont()]}>{t('home.loadError')}</Text>
        <Pressable onPress={() => void reload()} style={styles.retry}>
          <Text style={[styles.retryText, uiFont('bold')]}>{t('home.retry')}</Text>
        </Pressable>
      </View>
    );
  }

  if (!data) {
    return (
      <View style={styles.centered}>
        <Text style={[styles.empty, uiFont()]}>{t('home.empty')}</Text>
      </View>
    );
  }

  const { summary, weeks, daily, softLock, days, path, me, micro } = data;
  const currentDay = path.current_day ?? summary.current_day;
  const weekNum = resolveWeek(days, currentDay);
  const currentSeq =
    currentDay != null
      ? (days.find((d) => d.day === currentDay)?.seq ?? currentDay)
      : null;
  const weekRows = days.filter((d) => d.week === weekNum);

  return (
    <View style={styles.screen}>
      <HomeSummaryHeader
        name={me.name || summary.name}
        image={me.image}
        streak={summary.streak.current}
        graceLine={summary.streak.grace_line}
        showUpgradeButton={showUpgradeButton}
      />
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
        {ent?.billing_issue ? <BillingIssueBanner /> : null}
        {daily ? <DailyReviewCard home={daily} softLock={softLock} /> : null}

        {weeks ? (
          <WeekMissions
            weeks={weeks}
            currentDay={currentDay}
            currentDaySteps={summary.current_day_steps}
            currentDaySeq={currentSeq}
          />
        ) : null}

        {!weekRows.length ? (
          <Text style={[styles.empty, uiFont()]}>{t('home.empty')}</Text>
        ) : (
          <PathRoadmap
            week={weekNum}
            days={days}
            currentDay={currentDay}
            coverUrl={path.cover_url ?? null}
            deckLeft={summary.deck.left}
            deckTotal={summary.deck.total}
            currentDaySteps={summary.current_day_steps}
            suggestion={summary.suggestion}
            masteryLine={summary.mastery.line_eg}
            hideCoachDailyReview={Boolean(weeks?.replaces_daily)}
            weekReviewHref={
              weeks?.current_week
                ? `/review?week=${weeks.current_week.number}`
                : null
            }
            micro={micro}
          />
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.paper },
  scroll: { flex: 1 },
  root: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 12,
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
  empty: { fontSize: 16, color: tokens.inkMuted, lineHeight: 24 },
  error: { fontSize: 16, color: tokens.ink, textAlign: 'center' },
  retry: {
    backgroundColor: tokens.primaryTint,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryText: { color: tokens.primary },
});
