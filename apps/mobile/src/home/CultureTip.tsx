import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { tokens, type RtSegment } from '@a-z-talkie/shared';
import { RichText } from '../lesson/RichText';
import { Icon } from '../ui/Icon';
import { uiFont, latinFont } from '../ui/type';
export function CultureTip() {
  const { t } = useTranslation();
  const segments: RtSegment[] = [
    { lang: 'eg', text: t('home.cultureTipBefore') },
    { lang: 'tl', text: '"Bom dia"', bold: true, group: 'a' },
    { lang: 'eg', text: t('home.cultureTipOr') },
    { lang: 'tl', text: '"Boa tarde"', bold: true, group: 'a' },
    { lang: 'eg', text: t('home.cultureTipAfter') },
  ];

  return (
    <View style={styles.card}>
      <View style={styles.iconWrap}>
        <Icon name="lightbulb" size={24} color={tokens.primary} />
      </View>
      <View style={styles.body}>
        <View style={styles.kickerRow}>
          <Text style={[styles.kicker, uiFont('bold')]}>
            {t('home.cultureTip')}
          </Text>
          <View style={styles.dot} />
          <Text style={[styles.en, latinFont]}>{t('home.cultureTipEn')}</Text>
        </View>
        <RichText
          segments={segments}
          style={{ ...styles.copy, ...uiFont() }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.card,
    padding: 14,
  },
  iconWrap: {
    marginTop: 2,
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.primaryTint,
  },
  body: { flex: 1, gap: 4 },
  kickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  kicker: { fontSize: 11, color: tokens.success },
  dot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: tokens.sand,
  },
  en: { fontSize: 11, color: tokens.inkMuted },
  copy: { fontSize: 12, lineHeight: 18, color: tokens.ink },
});
