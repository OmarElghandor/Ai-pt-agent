import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { formatCount } from '../lib/formatLocale';
import { latinFont, uiFont } from '../ui/type';
import { imageUri } from './imageUri';

export type ImageCell = {
  id: string;
  url?: string | null;
  label: string;
  state?: 'idle' | 'correct' | 'wrong';
};

export function ImageGrid({
  cells,
  onPick,
  disabled,
}: {
  cells: ImageCell[];
  onPick?: (id: string, index: number) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.wrap}>
      <Text style={[styles.caption, uiFont()]}>
        {t('practice.findImage', {
          n: formatCount(1),
          max: formatCount(6),
        })}
      </Text>
      <View style={styles.grid}>
        {cells.slice(0, 4).map((cell, i) => {
          const uri = imageUri(cell.url);
          const tone =
            cell.state === 'correct'
              ? styles.correct
              : cell.state === 'wrong'
                ? styles.wrong
                : null;
          return (
            <Pressable
              key={cell.id}
              disabled={disabled || cell.state === 'correct'}
              onPress={() => onPick?.(cell.id, i)}
              style={[styles.cell, tone]}
              accessibilityLabel={cell.label || t('practice.findImage', { n: formatCount(i + 1), max: formatCount(4) })}
            >
              {uri ? (
                <Image source={{ uri }} style={styles.img} resizeMode="cover" />
              ) : (
                <View style={styles.empty} />
              )}
              {cell.state === 'correct' && cell.label ? (
                <Text style={[styles.ok, uiFont()]}>
                  {t('practice.imageCorrect', { tl: cell.label })}
                </Text>
              ) : null}
              {cell.state === 'wrong' ? (
                <Text style={[styles.bad, uiFont()]}>{t('practice.wrongPick')}</Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  caption: { fontSize: 12, color: tokens.inkMuted },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: {
    width: '48%',
    overflow: 'hidden',
    borderRadius: 16,
    backgroundColor: tokens.panel,
  },
  img: { width: '100%', aspectRatio: 1 },
  empty: { width: '100%', aspectRatio: 1, backgroundColor: tokens.nested },
  correct: { borderWidth: 2, borderColor: tokens.success },
  wrong: { borderWidth: 2, borderColor: tokens.warning },
  ok: { padding: 4, fontSize: 11, color: tokens.successText },
  bad: { padding: 4, fontSize: 11, color: tokens.warningText },
  tl: { ...latinFont },
});
