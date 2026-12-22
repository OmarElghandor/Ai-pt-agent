import { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import * as Notifications from 'expo-notifications';
import {
  COURSE_REGISTRY,
  EntitlementsResponseSchema,
  isEntitlementActive,
  tokens,
  type CourseId,
  type UiLocale,
} from '@a-z-talkie/shared';
import { apiFetch } from '../src/lib/api';
import { clientErrorMessage } from '../src/lib/errors';
import { getUiLocale, setUiLocale } from '../src/lib/i18n';
import { scheduleDailyStudyReminder } from '../src/cards/notifications';

type Step =
  | 'uiLanguage'
  | 'course'
  | 'name'
  | 'gender'
  | 'studyLevel'
  | 'consent'
  | 'reminder';

const LIVE_COURSES = COURSE_REGISTRY.filter((c) => c.status === 'live');

function courseLabel(id: string, t: (k: string) => string): string {
  if (id === 'arz-pt-PT-portugal') return t('onboarding.coursePt');
  if (id === 'arz-en') return t('onboarding.courseEn');
  if (id === 'arz-de' || id === 'en-de') return t('onboarding.courseDe');
  return id;
}

export default function OnboardingScreen() {
  const { t, i18n } = useTranslation();
  const skipCourse = LIVE_COURSES.length <= 1;
  const steps = useMemo(() => {
    const s: Step[] = ['uiLanguage'];
    if (!skipCourse) s.push('course');
    s.push('name', 'gender', 'studyLevel', 'consent', 'reminder');
    return s;
  }, [skipCourse]);

  const [idx, setIdx] = useState(0);
  const [locale, setLocale] = useState<UiLocale>(getUiLocale());
  const [course, setCourse] = useState<CourseId>(
    LIVE_COURSES[0]?.id ?? 'arz-pt-PT-portugal',
  );
  const [name, setName] = useState('');
  const [gender, setGender] = useState<'m' | 'f' | null>(null);
  const [pace, setPace] = useState<'light' | 'normal' | 'intense'>('normal');
  const [reminderHour, setReminderHour] = useState('19');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const step = steps[idx]!;

  async function next() {
    if (step === 'uiLanguage') {
      await setUiLocale(locale);
      setIdx((i) => i + 1);
      return;
    }
    if (step === 'consent') {
      setIdx((i) => i + 1);
      return;
    }
    if (idx < steps.length - 1) {
      setIdx((i) => i + 1);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const hour = Number(reminderHour) || 19;
      await Notifications.requestPermissionsAsync();
      await scheduleDailyStudyReminder({
        hour,
        title: t('common.appName'),
        body: t('onboarding.reminderTime'),
      });
      const res = await apiFetch('/api/v2/me', {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim() || undefined,
          gender,
          ui_locale: locale,
          active_course: course,
          practice: { pace },
          reminders: {
            daily_enabled: true,
            hour,
          },
          ai_consent: true,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          onboarded_at: new Date().toISOString(),
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
          code?: string;
        };
        const rawCode = body.error ?? body.code ?? `onboarding_${res.status}`;
        setError(
          clientErrorMessage(new Error(rawCode), {
            status: res.status,
            context: { screen: 'onboarding', code: body.code },
          }),
        );
        return;
      }
      try {
        const entRes = await apiFetch('/api/v2/entitlements');
        if (entRes.ok) {
          const parsed = EntitlementsResponseSchema.safeParse(await entRes.json());
          if (
            parsed.success &&
            parsed.data.paywall_visible &&
            !isEntitlementActive(parsed.data)
          ) {
            router.replace('/paywall?from=onboarding');
            return;
          }
        }
      } catch {
        /* continue to home if entitlement lookup fails */
      }
      router.replace('/(tabs)');
    } catch (e) {
      setError(clientErrorMessage(e, { context: { screen: 'onboarding' } }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.root}>
      <Text style={styles.progress}>
        {idx + 1} / {steps.length}
      </Text>

      {step === 'uiLanguage' ? (
        <View style={styles.block}>
          <Text style={styles.title}>{t('onboarding.uiLanguage')}</Text>
          {(['ar-EG', 'en'] as const).map((l) => (
            <Pressable
              key={l}
              style={[styles.chip, locale === l && styles.chipOn]}
              onPress={() => {
                setLocale(l);
                void i18n.changeLanguage(l);
              }}
            >
              <Text style={styles.chipText}>
                {l === 'ar-EG' ? 'العربية' : 'English'}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {step === 'course' ? (
        <View style={styles.block}>
          <Text style={styles.title}>{t('onboarding.pickCourse')}</Text>
          {LIVE_COURSES.map((c) => (
            <Pressable
              key={c.id}
              style={[styles.chip, course === c.id && styles.chipOn]}
              onPress={() => setCourse(c.id)}
            >
              <Text style={styles.chipText}>{courseLabel(c.id, t)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {step === 'name' ? (
        <View style={styles.block}>
          <Text style={styles.title}>{t('onboarding.yourName')}</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder={t('onboarding.yourName')}
            placeholderTextColor={tokens.meta}
          />
        </View>
      ) : null}

      {step === 'gender' ? (
        <View style={styles.block}>
          <Text style={styles.title}>{t('onboarding.yourGender')}</Text>
          <Pressable
            style={[styles.chip, gender === 'm' && styles.chipOn]}
            onPress={() => setGender('m')}
          >
            <Text style={styles.chipText}>{t('onboarding.genderM')}</Text>
          </Pressable>
          <Pressable
            style={[styles.chip, gender === 'f' && styles.chipOn]}
            onPress={() => setGender('f')}
          >
            <Text style={styles.chipText}>{t('onboarding.genderF')}</Text>
          </Pressable>
        </View>
      ) : null}

      {step === 'studyLevel' ? (
        <View style={styles.block}>
          <Text style={styles.title}>{t('onboarding.studyLevel')}</Text>
          {(
            [
              ['light', 'studyLight'],
              ['normal', 'studyNormal'],
              ['intense', 'studyIntensive'],
            ] as const
          ).map(([id, key]) => (
            <Pressable
              key={id}
              style={[styles.chip, pace === id && styles.chipOn]}
              onPress={() => setPace(id)}
            >
              <Text style={styles.chipText}>{t(`onboarding.${key}`)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {step === 'consent' ? (
        <View style={styles.block}>
          <Text style={styles.title}>{t('onboarding.consentTitle')}</Text>
          <Text style={styles.body}>{t('onboarding.consentWhat')}</Text>
          <Text style={styles.body}>{t('onboarding.consentWho')}</Text>
          <Text style={styles.body}>{t('onboarding.consentWhy')}</Text>
        </View>
      ) : null}

      {step === 'reminder' ? (
        <View style={styles.block}>
          <Text style={styles.title}>{t('onboarding.reminderTime')}</Text>
          <TextInput
            style={styles.input}
            keyboardType="number-pad"
            value={reminderHour}
            onChangeText={setReminderHour}
            placeholder="19"
            placeholderTextColor={tokens.meta}
          />
          <Text style={styles.body}>{t('onboarding.notifyAsk')}</Text>
        </View>
      ) : null}

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.error}>{error}</Text>
          <Pressable
            style={styles.retryBtn}
            disabled={busy}
            onPress={() => void next()}
          >
            <Text style={styles.retryText}>{t('common.retry')}</Text>
          </Pressable>
        </View>
      ) : null}

      <Pressable
        style={[styles.cta, busy && { opacity: 0.6 }]}
        disabled={busy}
        onPress={() => void next()}
      >
        <Text style={styles.ctaText}>
          {step === 'consent'
            ? t('onboarding.consentAgree')
            : t('onboarding.continue')}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flexGrow: 1,
    backgroundColor: tokens.paper,
    padding: 24,
    paddingTop: 64,
    gap: 16,
  },
  progress: { color: tokens.meta, textAlign: 'center' },
  block: { gap: 12 },
  title: { fontSize: 22, fontWeight: '700', color: tokens.ink },
  body: { fontSize: 15, color: tokens.inkMuted, lineHeight: 22 },
  chip: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.line,
    padding: 14,
    backgroundColor: tokens.card,
  },
  chipOn: {
    borderColor: tokens.primary,
    backgroundColor: tokens.primaryTint,
  },
  chipText: { color: tokens.ink, fontSize: 16 },
  input: {
    borderWidth: 1,
    borderColor: tokens.line,
    borderRadius: 12,
    padding: 14,
    backgroundColor: tokens.input,
    color: tokens.ink,
    fontSize: 16,
  },
  cta: {
    marginTop: 24,
    backgroundColor: tokens.primary,
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
  },
  ctaText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  errorBox: { gap: 8, alignItems: 'flex-start' },
  error: { color: tokens.attention },
  retryBtn: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: tokens.primary,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  retryText: { color: tokens.primary, fontWeight: '600', fontSize: 14 },
});
