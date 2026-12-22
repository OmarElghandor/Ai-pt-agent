import { Pressable, StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { uiFont } from '../ui/type';

/**
 * Compact header pill placed on the logical end side of main headers
 * (top-left in Arabic RTL, top-right in English LTR per 26-paywall Q4).
 */
export function UpgradeButton() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.push('/paywall')}
      style={styles.pill}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={t('paywall.upgradeButton')}
    >
      <Text style={[styles.label, uiFont('bold')]}>
        {t('paywall.upgradeButton')}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: tokens.primary,
    backgroundColor: tokens.primaryTint,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  label: {
    fontSize: 12,
    color: tokens.primary,
  },
});
