import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tokens } from '@a-z-talkie/shared';
import { formatCount } from '../lib/formatLocale';
import { UpgradeButton } from '../paywall/UpgradeButton';
import { uiFont } from '../ui/type';

function firstName(name: string): string {
  const part = name.trim().split(/\s+/)[0];
  return part || name;
}

function greetingKey(hour: number): string {
  if (hour < 12) return 'home.greetingMorning';
  if (hour < 18) return 'home.greetingAfternoon';
  return 'home.greetingEvening';
}

export function HomeSummaryHeader({
  name,
  image,
  streak,
  graceLine,
  showUpgradeButton,
}: {
  name: string;
  image: string | null;
  streak: number;
  graceLine: string | null;
  showUpgradeButton?: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const displayName = firstName(name);
  const initial = displayName.slice(0, 1).toUpperCase();
  const greeting = t(greetingKey(new Date().getHours()), { name: displayName });

  return (
    <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
      <Pressable
        onPress={() => router.push('/(tabs)/me')}
        style={styles.identity}
        accessibilityRole="button"
        accessibilityLabel={t('home.tabsMe')}
      >
        <View style={styles.avatarRing}>
          {image ? (
            <Image
              source={{ uri: image }}
              style={styles.avatar}
              accessibilityLabel=""
              alt=""
            />
          ) : (
            <View style={styles.avatarFallback}>
              <Text style={[styles.initial, uiFont('bold')]}>{initial}</Text>
            </View>
          )}
        </View>
        <View style={styles.names}>
          <Text style={[styles.greeting, uiFont('bold')]} numberOfLines={1}>
            {greeting}
          </Text>
          <Text style={[styles.sub, uiFont('semibold')]} numberOfLines={1}>
            {t('home.greetingSub')}
          </Text>
        </View>
      </Pressable>
      <View style={styles.streakCol}>
        <View style={styles.endActions}>
          {showUpgradeButton ? <UpgradeButton /> : null}
          <View style={styles.streakPill}>
            <Text style={styles.flame}>🔥</Text>
            <Text style={[styles.streakText, uiFont('bold')]}>
              {t('home.streak', { count: formatCount(streak) })}
            </Text>
          </View>
        </View>
        {graceLine ? (
          <Text style={[styles.grace, uiFont()]} numberOfLines={2}>
            {graceLine}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: tokens.line,
    backgroundColor: tokens.paper,
  },
  identity: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarRing: {
    width: 40,
    height: 40,
    borderRadius: 20,
    padding: 2,
    backgroundColor: tokens.primaryTint,
    borderWidth: 2,
    borderColor: tokens.primaryTint,
    overflow: 'hidden',
  },
  avatar: { width: '100%', height: '100%', borderRadius: 18 },
  avatarFallback: {
    flex: 1,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.primaryTint,
  },
  initial: { fontSize: 14, color: tokens.primary },
  names: { flex: 1, minWidth: 0 },
  greeting: { fontSize: 16, color: tokens.ink },
  sub: { fontSize: 12, color: tokens.inkMuted, marginTop: 2 },
  streakCol: { alignItems: 'flex-end', gap: 2 },
  endActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.card,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  flame: { fontSize: 12 },
  streakText: { fontSize: 12, color: tokens.primary },
  grace: { fontSize: 10, color: tokens.inkMuted, textAlign: 'right' },
});
