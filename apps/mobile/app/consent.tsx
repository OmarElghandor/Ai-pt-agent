import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { apiFetch } from '../src/lib/api';

export default function ConsentScreen() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function agree() {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v2/me', {
        method: 'PATCH',
        body: JSON.stringify({ ai_consent: true }),
      });
      if (!res.ok) throw new Error('consent_failed');
      router.replace('/(tabs)');
    } catch {
      setError(t('errors.generic'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.root}>
      <Text style={styles.title}>{t('onboarding.consentTitle')}</Text>
      <Text style={styles.body}>{t('onboarding.consentWhat')}</Text>
      <Text style={styles.body}>{t('onboarding.consentWho')}</Text>
      <Text style={styles.body}>{t('onboarding.consentWhy')}</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Pressable
        style={[styles.cta, busy && { opacity: 0.6 }]}
        disabled={busy}
        onPress={() => void agree()}
      >
        <Text style={styles.ctaText}>{t('onboarding.consentAgree')}</Text>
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
    gap: 14,
  },
  title: { fontSize: 22, fontWeight: '700', color: tokens.ink },
  body: { fontSize: 16, color: tokens.inkMuted, lineHeight: 24 },
  cta: {
    marginTop: 16,
    backgroundColor: tokens.primary,
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
  },
  ctaText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  error: { color: tokens.attention },
});
