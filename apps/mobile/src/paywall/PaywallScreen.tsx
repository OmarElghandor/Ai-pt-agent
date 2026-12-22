import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import {
  EntitlementsResponseSchema,
  defaultSelectedPlanId,
  isEntitlementActive,
  resolvePlanTrialDisplay,
  tokens,
  type EntitlementsResponse,
  type ParsedIsoDuration,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { API_BASE_URL } from '../lib/config';
import { formatCount } from '../lib/formatLocale';
import { getUiLocale } from '../lib/i18n';
import { useSession } from '../lib/auth-client';
import { scheduleTrialEndingReminder } from '../cards/notifications';
import { useUsage, type UsageKindName } from '../usage/useUsage';
import { Icon } from '../ui/Icon';
import { uiFont } from '../ui/type';
import {
  initPurchases,
  loadStorePlans,
  manageSubscriptions,
  purchasePremium,
  purchasesConfigured,
  restorePurchases,
  storeDisplayName,
  type StorePlanOption,
} from './purchases';

const USAGE_ROWS: UsageKindName[] = [
  'chat_turns',
  'roleplay_calls',
  'review_turns',
  'mic_answers',
  'explain_answers',
];

const POLL_ATTEMPTS = 7;
const POLL_INTERVAL_MS = 1500;

function formatDurationLabel(
  duration: ParsedIsoDuration,
  t: (k: string, opts?: Record<string, unknown>) => string,
): string {
  const count = formatCount(duration.value);
  if (duration.unit === 'day') return t('paywall.durationDays', { count });
  if (duration.unit === 'week') return t('paywall.durationWeeks', { count });
  if (duration.unit === 'month') return t('paywall.durationMonths', { count });
  return t('paywall.durationYears', { count });
}

function formatDateForLocale(date: Date | string): string {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const tag = getUiLocale() === 'ar-EG' ? 'ar-EG' : 'en-US';
  return new Intl.DateTimeFormat(tag, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(d);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function PaywallScreen({ from }: { from?: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { data: session } = useSession();
  const userId = (session?.user as { id?: string } | undefined)?.id;
  const { usage } = useUsage();

  const [ent, setEnt] = useState<EntitlementsResponse | null>(null);
  const [plans, setPlans] = useState<StorePlanOption[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [remindBeforeEnd, setRemindBeforeEnd] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [activating, setActivating] = useState(false);
  const [activatedSlow, setActivatedSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const isOnboarding = from === 'onboarding';

  const closePaywall = useCallback(() => {
    if (isOnboarding) {
      router.replace('/(tabs)');
      return;
    }
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/(tabs)');
  }, [isOnboarding, router]);

  const fetchEntitlement = useCallback(async (): Promise<EntitlementsResponse | null> => {
    const res = await apiFetch('/api/v2/entitlements');
    if (!res.ok) throw new Error(`ent_${res.status}`);
    const parsed = EntitlementsResponseSchema.safeParse(await res.json());
    if (!parsed.success) throw new Error('ent_shape');
    return parsed.data;
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [loadedPlans, loadedEnt] = await Promise.all([
        (async () => {
          if (!userId || !purchasesConfigured()) return [];
          const ready = await initPurchases(userId);
          if (!ready) return [];
          return loadStorePlans().catch(() => []);
        })(),
        fetchEntitlement(),
      ]);
      setPlans(loadedPlans);
      setSelectedId((prev) =>
        prev && loadedPlans.some((p) => p.id === prev)
          ? prev
          : defaultSelectedPlanId(loadedPlans),
      );
      setEnt(loadedEnt);
    } catch {
      setError(t('paywall.loadError'));
    } finally {
      setLoading(false);
    }
  }, [userId, fetchEntitlement, t]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const active = isEntitlementActive(ent);
  const selectedPlan = plans.find((p) => p.id === selectedId) ?? plans[0] ?? null;
  const selectedTrial = selectedPlan
    ? resolvePlanTrialDisplay({
        trialEligible: selectedPlan.trialEligible,
        trialPeriodIso: selectedPlan.trialPeriodIso,
      })
    : null;
  const selectedTrialDuration = selectedTrial
    ? formatDurationLabel(selectedTrial.duration, t)
    : null;
  const selectedEveryPeriod = selectedPlan
    ? t(`paywall.everyPeriod.${selectedPlan.periodKind}`)
    : '';
  const storeName = storeDisplayName();

  async function onSubscribe() {
    if (!selectedPlan) {
      setNote(t('paywall.notConfigured'));
      return;
    }
    setBusy(true);
    setError(null);
    setNote(null);
    setActivatedSlow(false);

    const result = await purchasePremium(selectedPlan);
    setBusy(false);

    if (!result.ok) {
      if (result.reason !== 'cancelled') setError(t('paywall.purchaseError'));
      return;
    }

    if (selectedTrial && remindBeforeEnd) {
      void scheduleTrialEndingReminder({
        trialEndDate: selectedTrial.firstChargeDate,
        title: t('paywall.remindNotifTitle'),
        body: t('paywall.remindNotifBody', {
          price: selectedPlan.priceString,
          period: selectedEveryPeriod,
          store: storeName,
        }),
      });
    }

    // Poll server entitlement until webhook confirms activation (~10 s max).
    setActivating(true);
    let confirmed = false;
    for (let i = 0; i < POLL_ATTEMPTS; i++) {
      try {
        const latest = await fetchEntitlement();
        if (latest) {
          setEnt(latest);
          if (isEntitlementActive(latest)) {
            confirmed = true;
            break;
          }
        }
      } catch {
        /* keep polling quietly */
      }
      if (i < POLL_ATTEMPTS - 1) {
        await wait(POLL_INTERVAL_MS);
      }
    }
    setActivating(false);
    if (!confirmed) {
      setActivatedSlow(true);
    }
  }

  async function onRestore() {
    setBusy(true);
    setNote(null);
    setError(null);
    const ok = await restorePurchases();
    setBusy(false);
    if (!ok) {
      setNote(t('paywall.notConfigured'));
      return;
    }
    setNote(t('paywall.restoreDone'));
    await refresh();
  }

  const sourceKey =
    ent?.source === 'app_store'
      ? 'paywall.sourceAppStore'
      : ent?.source === 'play_store'
        ? 'paywall.sourcePlayStore'
        : ent?.source === 'web'
          ? 'paywall.sourceWeb'
          : ent?.source === 'promo'
            ? 'paywall.sourcePromo'
            : null;

  const free = usage?.limits.free;
  const paid = usage?.limits.subscriber;

  // Close button is always rendered immediately from frame 1 (never delayed/hidden).
  const topBar = (
    <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
      <Pressable
        onPress={closePaywall}
        style={styles.closeBtn}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={isOnboarding ? t('paywall.later') : t('paywall.closeA11y')}
      >
        {isOnboarding ? (
          <Text style={[styles.laterText, uiFont('semibold')]}>
            {t('paywall.later')}
          </Text>
        ) : (
          <Icon name="close" size={24} color={tokens.ink} />
        )}
      </Pressable>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.screen}>
        {topBar}
        <View style={styles.center}>
          <ActivityIndicator color={tokens.primary} />
          <Text style={[styles.meta, uiFont()]}>{t('paywall.loading')}</Text>
        </View>
      </View>
    );
  }

  if (error && !ent) {
    return (
      <View style={styles.screen}>
        {topBar}
        <View style={styles.center}>
          <Text style={[styles.error, uiFont()]}>{error}</Text>
          <Pressable onPress={() => void refresh()} style={styles.ctaBtn}>
            <Text style={[styles.ctaText, uiFont('bold')]}>{t('paywall.retry')}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      {topBar}
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 24) + 16 },
        ]}
      >
        <Text style={[styles.title, uiFont('bold')]}>{t('paywall.title')}</Text>

        {ent?.billing_issue ? (
          <View style={styles.billingBanner}>
            <Text style={[styles.billingText, uiFont('semibold')]}>
              {t('paywall.billingIssueBanner')}
            </Text>
            <Pressable
              onPress={() => void manageSubscriptions()}
              style={styles.billingBtn}
            >
              <Text style={[styles.billingBtnText, uiFont('bold')]}>
                {t('paywall.manage')}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {activating ? (
          <View style={styles.statusCard}>
            <ActivityIndicator color={tokens.primary} />
            <Text style={[styles.statusTitle, uiFont('bold')]}>
              {t('paywall.activating')}
            </Text>
          </View>
        ) : null}

        {activatedSlow && !active ? (
          <View style={styles.statusCard}>
            <Text style={[styles.statusTitle, uiFont('semibold')]}>
              {t('paywall.activatingSlow')}
            </Text>
            <Pressable onPress={closePaywall} style={styles.ctaBtn}>
              <Text style={[styles.ctaText, uiFont('bold')]}>
                {t('paywall.continueHome')}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* Free vs Subscriber table — real numbers from server config */}
        {free && paid ? (
          <View style={styles.tableCard}>
            <View style={styles.tableHeader}>
              <Text style={[styles.tableColLabel, styles.tableKindCol, uiFont('semibold')]} />
              <Text style={[styles.tableColLabel, styles.tableNumCol, uiFont('bold')]}>
                {t('paywall.freeTier')}
              </Text>
              <Text
                style={[
                  styles.tableColLabel,
                  styles.tableNumCol,
                  styles.paidHeader,
                  uiFont('bold'),
                ]}
              >
                {t('paywall.paidTier')}
              </Text>
            </View>
            {USAGE_ROWS.map((kind) => (
              <View key={kind} style={styles.tableRow}>
                <Text style={[styles.tableKind, styles.tableKindCol, uiFont()]}>
                  {t(`usage.kind.${kind}`)}
                </Text>
                <Text style={[styles.tableNum, styles.tableNumCol, uiFont('semibold')]}>
                  {formatCount(free[kind])}
                </Text>
                <Text
                  style={[
                    styles.tableNum,
                    styles.tableNumCol,
                    styles.paidNum,
                    uiFont('bold'),
                  ]}
                >
                  {formatCount(paid[kind])}
                </Text>
              </View>
            ))}
            <Text style={[styles.alwaysFree, uiFont()]}>
              {t('paywall.alwaysFreeLine')}
            </Text>
          </View>
        ) : (
          <Text style={[styles.alwaysFree, uiFont()]}>
            {t('paywall.alwaysFreeLine')}
          </Text>
        )}

        {active ? (
          <View style={styles.activeCard}>
            <Text style={[styles.statusTitle, uiFont('bold')]}>
              {ent?.period_type === 'trial'
                ? t('paywall.trialActive')
                : t('paywall.active')}
            </Text>
            {ent?.expires_at ? (
              <Text style={[styles.meta, uiFont()]}>
                {ent.period_type === 'trial'
                  ? t('paywall.trialEndsOn', { date: formatDateForLocale(ent.expires_at) })
                  : ent.will_renew
                    ? t('paywall.renewsOn', { date: formatDateForLocale(ent.expires_at) })
                    : t('paywall.endsOn', { date: formatDateForLocale(ent.expires_at) })}
              </Text>
            ) : (
              <Text style={[styles.meta, uiFont()]}>{t('paywall.noExpiry')}</Text>
            )}
            {sourceKey ? <Text style={[styles.meta, uiFont()]}>{t(sourceKey)}</Text> : null}

            <Pressable
              disabled={busy}
              onPress={() => void manageSubscriptions()}
              style={styles.ctaBtn}
            >
              <Text style={[styles.ctaText, uiFont('bold')]}>{t('paywall.manage')}</Text>
            </Pressable>
            <Pressable onPress={closePaywall} style={styles.footerLink}>
              <Text style={[styles.footerLinkText, uiFont('semibold')]}>
                {t('paywall.continueHome')}
              </Text>
            </Pressable>
          </View>
        ) : (
          <>
            {/* Config-driven plan cards from RevenueCat offering */}
            {plans.length > 0 ? (
              <View style={styles.planList}>
                {plans.map((plan) => {
                  const selected = plan.id === selectedPlan?.id;
                  const periodLabel = t(`paywall.period.${plan.periodKind}`);
                  const everyLabel = t(`paywall.everyPeriod.${plan.periodKind}`);
                  const trial = resolvePlanTrialDisplay({
                    trialEligible: plan.trialEligible,
                    trialPeriodIso: plan.trialPeriodIso,
                  });
                  return (
                    <Pressable
                      key={plan.id}
                      onPress={() => setSelectedId(plan.id)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      style={[styles.planCard, selected && styles.planCardSelected]}
                    >
                      <View style={styles.planTopRow}>
                        <Text style={[styles.planTitle, uiFont('bold')]}>
                          {periodLabel}
                        </Text>
                        {plan.periodKind === 'year' ? (
                          <View style={styles.badge}>
                            <Text style={[styles.badgeText, uiFont('bold')]}>
                              {t('paywall.bestValue')}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      {/* Billed amount + period is strictly the largest price text */}
                      <Text style={[styles.billedPrice, uiFont('bold')]}>
                        {t('paywall.billedPrice', {
                          price: plan.priceString,
                          period: everyLabel,
                        })}
                      </Text>

                      {trial ? (
                        <Text style={[styles.trialLine, uiFont('semibold')]}>
                          {t('paywall.trialBadge', {
                            duration: formatDurationLabel(trial.duration, t),
                          })}
                        </Text>
                      ) : null}

                      {plan.pricePerMonthString && plan.periodKind !== 'month' ? (
                        <Text style={[styles.monthlyPrice, uiFont()]}>
                          {t('paywall.perMonthSecondary', {
                            price: plan.pricePerMonthString,
                          })}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <View style={styles.statusCard}>
                <Text style={[styles.meta, uiFont()]}>{t('paywall.notConfigured')}</Text>
              </View>
            )}

            {/* Main CTA */}
            <Pressable
              disabled={busy || activating || !selectedPlan}
              onPress={() => void onSubscribe()}
              style={[
                styles.ctaBtn,
                (busy || activating || !selectedPlan) && styles.ctaDisabled,
              ]}
            >
              <Text style={[styles.ctaText, uiFont('bold')]}>
                {selectedTrial && selectedTrialDuration
                  ? t('paywall.startTrialCta', { duration: selectedTrialDuration })
                  : t('paywall.subscribe')}
              </Text>
            </Pressable>

            {/* Required auto-renew & cancel terms */}
            {selectedPlan ? (
              <View style={styles.termsBlock}>
                <Text style={[styles.terms, uiFont()]}>
                  {selectedTrial
                    ? t('paywall.termsTrial', {
                        date: formatDateForLocale(selectedTrial.firstChargeDate),
                        price: selectedPlan.priceString,
                        period: selectedEveryPeriod,
                      })
                    : t('paywall.termsNoTrial', {
                        price: selectedPlan.priceString,
                        period: selectedEveryPeriod,
                      })}
                </Text>
                <Text style={[styles.terms, uiFont()]}>
                  {t('paywall.termsCancel', { store: storeName })}
                </Text>
              </View>
            ) : null}

            {/* O6: trial-ending reminder toggle — shown ONLY when eligible */}
            {selectedTrial ? (
              <View style={styles.toggleRow}>
                <Text style={[styles.toggleLabel, uiFont('semibold')]}>
                  {t('paywall.remindToggle')}
                </Text>
                <Switch
                  value={remindBeforeEnd}
                  onValueChange={setRemindBeforeEnd}
                  trackColor={{ false: tokens.line, true: tokens.primary }}
                />
              </View>
            ) : null}
          </>
        )}

        {note ? <Text style={[styles.note, uiFont()]}>{note}</Text> : null}
        {error ? <Text style={[styles.error, uiFont()]}>{error}</Text> : null}

        {/* Footer links: Terms · Privacy · Restore */}
        <View style={styles.footer}>
          <Pressable
            onPress={() => void Linking.openURL(`${API_BASE_URL}/terms`)}
            style={styles.footerLink}
          >
            <Text style={[styles.footerLinkText, uiFont('semibold')]}>
              {t('paywall.terms')}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => void Linking.openURL(`${API_BASE_URL}/privacy`)}
            style={styles.footerLink}
          >
            <Text style={[styles.footerLinkText, uiFont('semibold')]}>
              {t('paywall.privacy')}
            </Text>
          </Pressable>
          <Pressable
            disabled={busy}
            onPress={() => void onRestore()}
            style={styles.footerLink}
          >
            <Text style={[styles.footerLinkText, uiFont('semibold')]}>
              {t('paywall.restore')}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: tokens.paper,
  },
  topBar: {
    paddingHorizontal: 16,
    paddingBottom: 4,
    backgroundColor: tokens.paper,
    flexDirection: 'row',
    justifyContent: 'flex-start',
  },
  closeBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  laterText: {
    fontSize: 15,
    color: tokens.inkMuted,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 4,
    gap: 16,
  },
  title: {
    fontSize: 26,
    color: tokens.ink,
    lineHeight: 34,
  },
  billingBanner: {
    backgroundColor: tokens.attentionBg,
    borderRadius: 14,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: tokens.attention,
  },
  billingText: {
    fontSize: 14,
    color: tokens.attention,
  },
  billingBtn: {
    alignSelf: 'flex-start',
    backgroundColor: tokens.attention,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  billingBtnText: {
    color: tokens.paper,
    fontSize: 14,
  },
  tableCard: {
    backgroundColor: tokens.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: tokens.line,
    padding: 14,
    gap: 10,
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: tokens.line,
    paddingBottom: 8,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tableKindCol: { flex: 2 },
  tableNumCol: { flex: 1, textAlign: 'center' },
  tableColLabel: { fontSize: 13, color: tokens.inkMuted },
  paidHeader: { color: tokens.primary },
  tableKind: { fontSize: 14, color: tokens.ink },
  tableNum: { fontSize: 14, color: tokens.inkMuted },
  paidNum: { color: tokens.primary },
  alwaysFree: {
    fontSize: 13,
    color: tokens.inkMuted,
    lineHeight: 20,
    paddingTop: 4,
  },
  activeCard: {
    backgroundColor: tokens.primaryTint,
    borderRadius: 16,
    padding: 18,
    gap: 10,
  },
  statusCard: {
    backgroundColor: tokens.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: tokens.line,
    padding: 16,
    alignItems: 'center',
    gap: 10,
  },
  statusTitle: {
    fontSize: 18,
    color: tokens.ink,
  },
  planList: {
    gap: 12,
  },
  planCard: {
    backgroundColor: tokens.card,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: tokens.line,
    padding: 16,
    gap: 6,
  },
  planCardSelected: {
    borderColor: tokens.primary,
    backgroundColor: tokens.primaryTint,
  },
  planTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  planTitle: {
    fontSize: 16,
    color: tokens.ink,
  },
  badge: {
    backgroundColor: tokens.primary,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: {
    color: tokens.paper,
    fontSize: 12,
  },
  billedPrice: {
    fontSize: 22,
    fontWeight: '800',
    color: tokens.ink,
  },
  trialLine: {
    fontSize: 13,
    color: tokens.primary,
  },
  monthlyPrice: {
    fontSize: 13,
    color: tokens.inkMuted,
  },
  ctaBtn: {
    backgroundColor: tokens.primary,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaDisabled: {
    opacity: 0.5,
  },
  ctaText: {
    color: tokens.paper,
    fontSize: 17,
  },
  termsBlock: {
    gap: 6,
  },
  terms: {
    fontSize: 13,
    color: tokens.inkMuted,
    lineHeight: 20,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: tokens.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: tokens.line,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  toggleLabel: {
    flex: 1,
    fontSize: 14,
    color: tokens.ink,
  },
  meta: {
    fontSize: 14,
    color: tokens.inkMuted,
  },
  note: {
    fontSize: 14,
    color: tokens.primary,
    textAlign: 'center',
  },
  error: {
    fontSize: 14,
    color: tokens.attention,
    textAlign: 'center',
  },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 16,
    paddingTop: 4,
  },
  footerLink: {
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  footerLinkText: {
    fontSize: 13,
    color: tokens.primary,
  },
});
