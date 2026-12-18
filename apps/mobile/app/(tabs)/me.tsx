import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { authClient } from '../../src/lib/auth-client';

export default function MeTab() {
  const { t } = useTranslation();
  return (
    <View style={styles.root}>
      <Text style={styles.title}>{t('home.tabsMe')}</Text>
      <Pressable style={styles.row} onPress={() => router.push('/paywall')}>
        <Text style={styles.rowText}>{t('paywall.statusRow')}</Text>
      </Pressable>
      <Pressable style={styles.row} onPress={() => router.push('/settings')}>
        <Text style={styles.rowText}>{t('settings.title')}</Text>
      </Pressable>
      <Pressable
        style={[styles.row, styles.danger]}
        onPress={() => void authClient.signOut().then(() => router.replace('/sign-in'))}
      >
        <Text style={[styles.rowText, { color: tokens.danger }]}>
          {t('auth.signOut')}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: tokens.paper, padding: 24, gap: 12 },
  title: { fontSize: 28, fontWeight: '700', color: tokens.ink, marginBottom: 8 },
  row: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.line,
    padding: 16,
    backgroundColor: tokens.card,
  },
  danger: { borderColor: '#FFDAD6' },
  rowText: { fontSize: 16, color: tokens.ink },
});
