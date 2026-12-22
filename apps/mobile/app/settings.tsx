import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  entitlementPlanKind,
  liveCourses,
  tokens,
  type UiLocale,
} from '@a-z-talkie/shared';
import { API_BASE_URL } from '../src/lib/config';
import { getUiLocale, setUiLocale } from '../src/lib/i18n';
import { apiFetch } from '../src/lib/api';
import { authClient } from '../src/lib/auth-client';
import {
  readNourMute,
  readPlayMode,
  writeNourMute,
  writePlayMode,
} from '../src/lesson/prefs';
import { useUsage } from '../src/usage/useUsage';
import {
  manageSubscriptions,
  restorePurchases,
} from '../src/paywall/purchases';
import { usePaywallState } from '../src/paywall/usePaywallState';

function formatSubDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const tag = getUiLocale() === 'ar-EG' ? 'ar-EG' : 'en-US';
  return new Intl.DateTimeFormat(tag, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(d);
}

export default function SettingsScreen() {
  const { t } = useTranslation();
  const [locale, setLocale] = useState<UiLocale>(getUiLocale());
  const [busy, setBusy] = useState(false);
  const [restoreNote, setRestoreNote] = useState<string | null>(null);
  const [pace, setPace] = useState<'light' | 'normal' | 'intense'>('normal');
  const [course, setCourse] = useState('arz-pt-PT-portugal');
  const [muted, setMuted] = useState(false);
  const [playMode, setPlayMode] = useState<'chat' | 'pages'>('chat');
  const [consentAt, setConsentAt] = useState<string | null>(null);
  const { usage } = useUsage();
  const {
    entitlement,
    active: subActive,
    paywallVisible,
    billingIssue,
    reload: reloadEntitlement,
  } = usePaywallState();
  const courses = liveCourses();

  const load = useCallback(async () => {
    const [meRes, mute, mode] = await Promise.all([
      apiFetch('/api/v2/me'),
      readNourMute(),
      readPlayMode(),
    ]);
    setMuted(mute);
    setPlayMode(mode);
    if (!meRes.ok) return;
    const json = (await meRes.json()) as {
      user?: {
        practice?: { pace?: 'light' | 'normal' | 'intense' };
        active_course?: string | null;
        ai_consent_at?: string | null;
      };
    };
    if (json.user?.practice?.pace) setPace(json.user.practice.pace);
    if (json.user?.active_course) setCourse(json.user.active_course);
    setConsentAt(json.user?.ai_consent_at ?? null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openPrivacy() {
    void Linking.openURL(`${API_BASE_URL}/privacy`);
  }
  function openTerms() {
    void Linking.openURL(`${API_BASE_URL}/terms`);
  }

  async function onRestore() {
    setBusy(true);
    setRestoreNote(null);
    const ok = await restorePurchases();
    setBusy(false);
    setRestoreNote(ok ? t('paywall.restoreDone') : t('paywall.notConfigured'));
    await reloadEntitlement();
  }

  function confirmDelete() {
    Alert.alert(t('settings.deleteConfirmTitle'), t('settings.deleteConfirmBody'), [
      { text: t('settings.deleteConfirmNo'), style: 'cancel' },
      {
        text: t('settings.deleteManageSub'),
        onPress: () => void manageSubscriptions(),
      },
      {
        text: t('settings.deleteConfirmYes'),
        style: 'destructive',
        onPress: () => void deleteAccount(),
      },
    ]);
  }

  async function deleteAccount() {
    setBusy(true);
    try {
      const res = await apiFetch('/api/v2/me/delete', {
        method: 'POST',
        body: JSON.stringify({ confirm: true }),
      });
      if (!res.ok) throw new Error('delete_failed');
      await authClient.signOut();
      router.replace('/sign-in');
    } catch {
      Alert.alert(t('settings.deleteFailed'));
      setBusy(false);
    }
  }

  async function patchMe(body: Record<string, unknown>) {
    await apiFetch('/api/v2/me', {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  const subStatusText = subActive
    ? entitlement?.period_type === 'trial'
      ? t('paywall.trialActive')
      : t('paywall.active')
    : entitlement?.status === 'expired'
      ? t('paywall.expired')
      : t('paywall.none');

  const subDateText = entitlement?.expires_at
    ? entitlement.period_type === 'trial'
      ? t('paywall.trialEndsOn', { date: formatSubDate(entitlement.expires_at) })
      : entitlement.will_renew
        ? t('paywall.renewsOn', { date: formatSubDate(entitlement.expires_at) })
        : t('paywall.endsOn', { date: formatSubDate(entitlement.expires_at) })
    : null;

  return (
    <ScrollView contentContainerStyle={styles.root}>
      <Text style={styles.title}>{t('settings.title')}</Text>
      <Text style={styles.label}>{t('settings.uiLanguage')}</Text>
      {(['ar-EG', 'en'] as const).map((l) => (
        <Pressable
          key={l}
          style={[styles.chip, locale === l && styles.chipOn]}
          onPress={() => {
            setLocale(l);
            void setUiLocale(l);
            void patchMe({ ui_locale: l });
          }}
        >
          <Text style={styles.chipText}>
            {l === 'ar-EG' ? 'العربية' : 'English'}
          </Text>
        </Pressable>
      ))}

      <Text style={[styles.label, { marginTop: 16 }]}>
        {t('settings.studyLevel')}
      </Text>
      {(
        [
          ['light', 'onboarding.studyLight'],
          ['normal', 'onboarding.studyNormal'],
          ['intense', 'onboarding.studyIntensive'],
        ] as const
      ).map(([id, key]) => (
        <Pressable
          key={id}
          style={[styles.chip, pace === id && styles.chipOn]}
          onPress={() => {
            setPace(id);
            void patchMe({ practice: { pace: id } });
          }}
        >
          <Text style={styles.chipText}>{t(key)}</Text>
        </Pressable>
      ))}

      {courses.length > 1 ? (
        <>
          <Text style={[styles.label, { marginTop: 16 }]}>
            {t('settings.course')}
          </Text>
          {courses.map((c) => (
            <Pressable
              key={c.id}
              style={[styles.chip, course === c.id && styles.chipOn]}
              onPress={() => {
                setCourse(c.id);
                void patchMe({ active_course: c.id });
              }}
            >
              <Text style={styles.chipText}>
                {c.id === 'arz-en'
                  ? t('settings.courseEn')
                  : t('settings.coursePt')}
              </Text>
            </Pressable>
          ))}
        </>
      ) : (
        <Text style={styles.meta}>
          {t('settings.course')}: {t('settings.coursePt')}
        </Text>
      )}

      <Pressable
        style={styles.row}
        onPress={() => {
          const next = !muted;
          setMuted(next);
          void writeNourMute(next);
        }}
      >
        <Text style={styles.rowText}>
          {t('settings.nourMute')}: {muted ? '✓' : '–'}
        </Text>
      </Pressable>

      <Text style={[styles.label, { marginTop: 8 }]}>
        {t('settings.lessonMode')}
      </Text>
      {(['chat', 'pages'] as const).map((mode) => (
        <Pressable
          key={mode}
          style={[styles.chip, playMode === mode && styles.chipOn]}
          onPress={() => {
            setPlayMode(mode);
            void writePlayMode(mode);
          }}
        >
          <Text style={styles.chipText}>
            {mode === 'chat' ? t('settings.lessonChat') : t('settings.lessonPages')}
          </Text>
        </Pressable>
      ))}

      {usage ? (
        <View style={styles.row}>
          <Text style={styles.rowText}>{t('settings.usageToday')}</Text>
          {(
            [
              'chat_turns',
              'roleplay_calls',
              'review_turns',
              'mic_answers',
              'explain_answers',
            ] as const
          ).map((kind) => (
            <Text key={kind} style={styles.meta}>
              {t(`usage.kind.${kind}`)}:{' '}
              {t('usage.usedOf', {
                used: usage.kinds[kind].used,
                limit: usage.kinds[kind].limit,
              })}
            </Text>
          ))}
        </View>
      ) : null}

      {/* Unified Subscription Card (26-paywall §3.1) */}
      <View style={styles.subCard}>
        <Text style={styles.subTitle}>{t('settings.subscriptionTitle')}</Text>
        <Text style={styles.rowText}>{subStatusText}</Text>
        {entitlement && (subActive || entitlement.product_id) ? (
          <Text style={styles.meta}>
            {t('settings.subscriptionPlan', {
              plan: t(`paywall.planName.${entitlementPlanKind(entitlement)}`),
            })}
          </Text>
        ) : null}
        {subDateText ? <Text style={styles.meta}>{subDateText}</Text> : null}
        {billingIssue ? (
          <Text style={styles.billingWarn}>
            {t('paywall.billingIssueBanner')}
          </Text>
        ) : null}
        {restoreNote ? <Text style={styles.meta}>{restoreNote}</Text> : null}

        <View style={styles.subActions}>
          {paywallVisible && !subActive ? (
            <Pressable
              style={styles.subPrimaryBtn}
              onPress={() => router.push('/paywall')}
            >
              <Text style={styles.subPrimaryText}>{t('paywall.subscribe')}</Text>
            </Pressable>
          ) : null}
          <Pressable
            style={styles.subSecondaryBtn}
            onPress={() => void manageSubscriptions()}
          >
            <Text style={styles.subSecondaryText}>{t('paywall.manage')}</Text>
          </Pressable>
          <Pressable
            disabled={busy}
            style={styles.subSecondaryBtn}
            onPress={() => void onRestore()}
          >
            <Text style={styles.subSecondaryText}>{t('paywall.restore')}</Text>
          </Pressable>
        </View>
      </View>

      <Pressable
        style={styles.row}
        onPress={() =>
          Alert.alert(
            t('settings.aiConsent'),
            consentAt
              ? `${t('settings.aiConsentOn')}\n${new Date(consentAt).toLocaleString()}`
              : t('onboarding.consentWhat'),
          )
        }
      >
        <Text style={styles.rowText}>{t('settings.aiConsent')}</Text>
      </Pressable>

      <Pressable style={styles.row} onPress={openPrivacy}>
        <Text style={styles.rowText}>{t('settings.privacy')}</Text>
      </Pressable>
      <Pressable style={styles.row} onPress={openTerms}>
        <Text style={styles.rowText}>{t('settings.terms')}</Text>
      </Pressable>

      <Pressable
        style={[styles.row, styles.danger]}
        disabled={busy}
        onPress={confirmDelete}
      >
        <Text style={[styles.rowText, { color: tokens.danger }]}>
          {t('settings.deleteAccount')}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: tokens.paper, padding: 24, gap: 10 },
  title: { fontSize: 24, fontWeight: '700', color: tokens.ink, marginBottom: 8 },
  label: { fontSize: 14, color: tokens.inkMuted },
  meta: { fontSize: 14, color: tokens.meta },
  chip: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.line,
    padding: 14,
  },
  chipOn: {
    borderColor: tokens.primary,
    backgroundColor: tokens.primaryTint,
  },
  chipText: { color: tokens.ink, fontSize: 16 },
  row: {
    marginTop: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.line,
    padding: 16,
    backgroundColor: tokens.card,
    gap: 4,
  },
  subCard: {
    marginTop: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: tokens.line,
    padding: 16,
    backgroundColor: tokens.card,
    gap: 6,
  },
  subTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: tokens.ink,
  },
  billingWarn: {
    fontSize: 13,
    fontWeight: '600',
    color: tokens.attention,
  },
  subActions: {
    gap: 8,
    marginTop: 6,
  },
  subPrimaryBtn: {
    backgroundColor: tokens.primary,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  subPrimaryText: {
    color: tokens.paper,
    fontWeight: '700',
    fontSize: 15,
  },
  subSecondaryBtn: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: tokens.line,
    paddingVertical: 10,
    alignItems: 'center',
  },
  subSecondaryText: {
    color: tokens.primary,
    fontWeight: '600',
    fontSize: 14,
  },
  danger: { borderColor: tokens.attentionBg },
  rowText: { fontSize: 16, color: tokens.ink },
});
