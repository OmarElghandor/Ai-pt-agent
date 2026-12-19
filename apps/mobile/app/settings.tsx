import { useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { tokens, type UiLocale } from '@a-z-talkie/shared';
import { API_BASE_URL } from '../src/lib/config';
import { getUiLocale, setUiLocale } from '../src/lib/i18n';
import { apiFetch } from '../src/lib/api';
import { authClient } from '../src/lib/auth-client';

export default function SettingsScreen() {
  const { t } = useTranslation();
  const [locale, setLocale] = useState<UiLocale>(getUiLocale());
  const [busy, setBusy] = useState(false);

  function openPrivacy() {
    void Linking.openURL(`${API_BASE_URL}/privacy`);
  }

  function confirmDelete() {
    Alert.alert(t('settings.deleteConfirmTitle'), t('settings.deleteConfirmBody'), [
      { text: t('settings.deleteConfirmNo'), style: 'cancel' },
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

  return (
    <View style={styles.root}>
      <Text style={styles.title}>{t('settings.title')}</Text>
      <Text style={styles.label}>{t('settings.uiLanguage')}</Text>
      {(['ar-EG', 'en'] as const).map((l) => (
        <Pressable
          key={l}
          style={[styles.chip, locale === l && styles.chipOn]}
          onPress={() => {
            setLocale(l);
            void setUiLocale(l);
            void apiFetch('/api/v2/me', {
              method: 'PATCH',
              body: JSON.stringify({ ui_locale: l }),
            });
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
      <Text style={styles.meta}>{t('settings.course')}</Text>

      <Pressable style={styles.row} onPress={openPrivacy}>
        <Text style={styles.rowText}>{t('settings.privacy')}</Text>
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: tokens.paper, padding: 24, gap: 10 },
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
  },
  danger: { borderColor: '#FFDAD6' },
  rowText: { fontSize: 16, color: tokens.ink },
});
