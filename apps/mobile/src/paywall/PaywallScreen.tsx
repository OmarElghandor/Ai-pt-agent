import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  EntitlementsResponseSchema,
  isEntitlementActive,
  tokens,
  type EntitlementsResponse,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { API_BASE_URL } from '../lib/config';
import { ScreenLoading } from '../ui/ScreenLoading';
import { useSession } from '../lib/auth-client';
import { useUsage } from '../usage/useUsage';
import {
  initPurchases,
  loadPremiumPackage,
  manageSubscriptions,
  purchasePremium,
  purchasesConfigured,
  restorePurchases,
  type StorePackage,
} from './purchases';

export function PaywallScreen() {
  const { t } = useTranslation();
  const { data: session } = useSession();
  const userId = (session?.user as { id?: string } | undefined)?.id;
  const { usage } = useUsage();

  const [ent, setEnt] = useState<EntitlementsResponse | null>(null);
  const [pkg, setPkg] = useState<StorePackage | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (userId && purchasesConfigured()) {
        await initPurchases(userId);
        const p = await loadPremiumPackage();
        setPkg(p);
      }
      const res = await apiFetch('/api/v2/entitlements');
      if (!res.ok) throw new Error(`ent_${res.status}`);
      const parsed = EntitlementsResponseSchema.safeParse(await res.json());
      if (!parsed.success) throw new Error('ent_shape');
      setEnt(parsed.data);
    } catch {
      setError(t('paywall.loadError'));
    } finally {
      setLoading(false);
    }
  }, [userId, t]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const active = isEntitlementActive(ent);

  async function onSubscribe() {
    if (!pkg) {
      setNote(t('paywall.notConfigured'));
      return;
    }
    setBusy(true);
    setNote(null);
    const result = await purchasePremium(pkg);
    setBusy(false);
    if (!result.ok) {
      if (result.reason !== 'cancelled') setError(t('paywall.purchaseError'));
      return;
    }
    await refresh();
    setTimeout(() => void refresh(), 1500);
  }

  async function onRestore() {
    setBusy(true);
    setNote(null);
    const ok = await restorePurchases();
    setBusy(false);
    if (!ok) {
      setNote(t('paywall.notConfigured'));
      return;
    }
    setNote(t('paywall.restoreDone'));
    await refresh();
  }

  if (loading) {
    return <ScreenLoading label={t('paywall.loading')} />;
  }

  if (error && !ent) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
        <Pressable onPress={() => void refresh()} style={styles.btn}>
          <Text style={styles.btnText}>{t('paywall.retry')}</Text>
        </Pressable>
      </View>
    );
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

  return (
    <ScrollView contentContainerStyle={styles.root}>
      <Text style={styles.title}>{t('paywall.title')}</Text>
      <Text style={styles.subtitle}>{t('paywall.subtitle')}</Text>

      <View style={styles.card}>
        <Text style={styles.status}>
          {active
            ? t('paywall.active')
            : ent?.status === 'expired'
              ? t('paywall.expired')
              : t('paywall.none')}
        </Text>
        {active && ent?.expires_at ? (
          <Text style={styles.meta}>
            {t('paywall.expires', {
              date: new Date(ent.expires_at).toLocaleDateString(),
            })}
          </Text>
        ) : active ? (
          <Text style={styles.meta}>{t('paywall.noExpiry')}</Text>
        ) : null}
        {sourceKey ? <Text style={styles.meta}>{t(sourceKey)}</Text> : null}
      </View>

      {free && paid ? (
        <View style={styles.tiers}>
          <View style={styles.tierCol}>
            <Text style={styles.tierTitle}>{t('paywall.freeTier')}</Text>
            <Text style={styles.meta}>{t('usage.kind.chat_turns')}: {free.chat_turns}</Text>
            <Text style={styles.meta}>{t('usage.kind.roleplay_calls')}: {free.roleplay_calls}</Text>
            <Text style={styles.meta}>{t('usage.kind.review_turns')}: {free.review_turns}</Text>
            <Text style={styles.meta}>{t('usage.kind.mic_answers')}: {free.mic_answers}</Text>
            <Text style={styles.meta}>{t('usage.kind.explain_answers')}: {free.explain_answers}</Text>
          </View>
          <View style={styles.tierCol}>
            <Text style={styles.tierTitle}>{t('paywall.paidTier')}</Text>
            <Text style={styles.meta}>{t('usage.kind.chat_turns')}: {paid.chat_turns}</Text>
            <Text style={styles.meta}>{t('usage.kind.roleplay_calls')}: {paid.roleplay_calls}</Text>
            <Text style={styles.meta}>{t('usage.kind.review_turns')}: {paid.review_turns}</Text>
            <Text style={styles.meta}>{t('usage.kind.mic_answers')}: {paid.mic_answers}</Text>
            <Text style={styles.meta}>{t('usage.kind.explain_answers')}: {paid.explain_answers}</Text>
          </View>
        </View>
      ) : null}

      {!active ? (
        <View style={styles.offer}>
          <Text style={styles.offerTitle}>
            {pkg?.title || t('paywall.productName')}
          </Text>
          <Text style={styles.meta}>{t('paywall.offerSixMonths')}</Text>
          {pkg?.priceString ? (
            <Text style={styles.price}>
              {t('paywall.periodPrice', {
                period: t('paywall.offerSixMonths'),
                price: pkg.priceString,
              })}
            </Text>
          ) : (
            <Text style={styles.meta}>{t('paywall.notConfigured')}</Text>
          )}
          <Text style={styles.meta}>{t('paywall.autoRenew')}</Text>
          <Text style={styles.meta}>{t('paywall.cancelHow')}</Text>
          <Pressable
            disabled={busy}
            onPress={() => void onSubscribe()}
            style={[styles.btn, busy && styles.btnDisabled]}
          >
            <Text style={styles.btnText}>{t('paywall.subscribe')}</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          disabled={busy}
          onPress={() => void manageSubscriptions()}
          style={styles.btn}
        >
          <Text style={styles.btnText}>{t('paywall.manage')}</Text>
        </Pressable>
      )}

      <Pressable
        disabled={busy}
        onPress={() => void onRestore()}
        style={styles.secondary}
      >
        <Text style={styles.secondaryText}>{t('paywall.restore')}</Text>
      </Pressable>

      <View style={styles.links}>
        <Pressable onPress={() => void Linking.openURL(`${API_BASE_URL}/terms`)}>
          <Text style={styles.secondaryText}>{t('paywall.terms')}</Text>
        </Pressable>
        <Pressable onPress={() => void Linking.openURL(`${API_BASE_URL}/privacy`)}>
          <Text style={styles.secondaryText}>{t('paywall.privacy')}</Text>
        </Pressable>
      </View>

      {note ? <Text style={styles.meta}>{note}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    backgroundColor: tokens.paper,
    padding: 24,
    gap: 14,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    padding: 24,
    backgroundColor: tokens.paper,
  },
  title: { fontSize: 28, fontWeight: '800', color: tokens.ink },
  subtitle: { fontSize: 16, color: tokens.inkMuted, lineHeight: 24 },
  card: {
    backgroundColor: tokens.panel,
    borderRadius: 14,
    padding: 16,
    gap: 6,
  },
  status: { fontSize: 18, fontWeight: '700', color: tokens.ink },
  offer: {
    backgroundColor: tokens.primaryTint,
    borderRadius: 16,
    padding: 18,
    gap: 10,
  },
  offerTitle: { fontSize: 20, fontWeight: '800', color: tokens.ink },
  price: { fontSize: 22, fontWeight: '700', color: tokens.primary },
  meta: { fontSize: 14, color: tokens.inkMuted },
  error: { fontSize: 14, color: tokens.attention },
  btn: {
    backgroundColor: tokens.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  btnDisabled: { opacity: 0.5 },
  btnText: { color: tokens.paper, fontWeight: '700', fontSize: 16 },
  secondary: { alignItems: 'center', paddingVertical: 8 },
  secondaryText: { color: tokens.primary, fontWeight: '600' },
  links: { flexDirection: 'row', justifyContent: 'center', gap: 24 },
  tiers: { flexDirection: 'row', gap: 12 },
  tierCol: {
    flex: 1,
    backgroundColor: tokens.panel,
    borderRadius: 14,
    padding: 12,
    gap: 6,
  },
  tierTitle: { fontSize: 16, fontWeight: '700', color: tokens.ink },
});
