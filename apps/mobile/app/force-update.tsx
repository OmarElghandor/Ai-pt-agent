import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { useForceUpdateGate } from '../src/lib/useForceUpdateGate';

export default function ForceUpdateScreen() {
  const { t } = useTranslation();
  const { storeUrl } = useForceUpdateGate();

  return (
    <View style={styles.root}>
      <Text style={styles.title}>{t('settings.forceUpdateTitle')}</Text>
      <Text style={styles.body}>{t('settings.forceUpdateBody')}</Text>
      <Pressable
        style={styles.cta}
        onPress={() => {
          if (storeUrl) void Linking.openURL(storeUrl);
        }}
      >
        <Text style={styles.ctaText}>{t('settings.forceUpdateCta')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: tokens.paper,
    padding: 24,
    justifyContent: 'center',
    gap: 16,
  },
  title: { fontSize: 24, fontWeight: '700', color: tokens.ink, textAlign: 'center' },
  body: { fontSize: 16, color: tokens.inkMuted, textAlign: 'center', lineHeight: 24 },
  cta: {
    backgroundColor: tokens.primary,
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
  },
  ctaText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
