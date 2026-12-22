import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import type { LimitReachedPayload } from '../lib/errors';
import { usePaywallState } from '../paywall/usePaywallState';

export function LimitSheet({
  hit,
  onLater,
}: {
  hit: LimitReachedPayload | null;
  onLater: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { paywallVisible } = usePaywallState();
  if (!hit) return null;
  const kindKey = `usage.kind.${hit.kind}`;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onLater}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>{t('usage.limitTitle')}</Text>
          <Text style={styles.body}>
            {t('usage.limitBody', { kind: t(kindKey) })}
          </Text>
          {paywallVisible ? (
            <Pressable
              style={styles.primary}
              onPress={() => {
                onLater();
                router.push('/paywall');
              }}
            >
              <Text style={styles.primaryText}>{t('usage.subscribe')}</Text>
            </Pressable>
          ) : null}
          <Pressable style={styles.secondary} onPress={onLater}>
            <Text style={styles.secondaryText}>{t('usage.later')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(20,40,42,0.35)',
    justifyContent: 'flex-end',
  },
  card: {
    backgroundColor: tokens.paper,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 24,
    gap: 12,
  },
  title: { fontSize: 20, fontWeight: '700', color: tokens.ink },
  body: { fontSize: 15, color: tokens.inkMuted, lineHeight: 22 },
  primary: {
    backgroundColor: tokens.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryText: { color: tokens.paper, fontWeight: '700', fontSize: 16 },
  secondary: { alignItems: 'center', paddingVertical: 8 },
  secondaryText: { color: tokens.primary, fontWeight: '600' },
});
