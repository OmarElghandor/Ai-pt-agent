import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { tokens, type MicroDailyClip } from '@a-z-talkie/shared';
import { Icon } from '../ui/Icon';
import { uiFont, latinFont } from '../ui/type';

export function DailyMicroCard({ clip }: { clip: MicroDailyClip | null }) {
  const { t } = useTranslation();
  const router = useRouter();
  if (!clip) return null;

  return (
    <Pressable
      onPress={() =>
        router.push({
          pathname: '/micro/[series]',
          params: {
            series: clip.series_slug,
            ...(clip.clip_slug ? { clip: clip.clip_slug } : {}),
          },
        })
      }
      style={styles.card}
    >
      <View style={styles.iconWrap}>
        <Icon name="graphic_eq" size={20} color={tokens.primary} />
      </View>
      <View style={styles.body}>
        <Text style={[styles.kicker, uiFont('semibold')]}>
          {t('home.dailyMicro')}
        </Text>
        <Text style={[styles.title, uiFont('bold')]} numberOfLines={1}>
          {clip.title_ar}
        </Text>
        <Text style={[styles.tl, latinFont]} numberOfLines={1}>
          {clip.title_tl}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    backgroundColor: tokens.card,
    padding: 12,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.primaryTint,
  },
  body: { flex: 1, minWidth: 0 },
  kicker: { fontSize: 12, color: tokens.primary },
  title: { fontSize: 14, color: tokens.ink },
  tl: { fontSize: 12, color: tokens.inkMuted, writingDirection: 'ltr' },
});
