import { StyleSheet, View } from 'react-native';
import { tokens } from '@a-z-talkie/shared';
import { AudioChip } from '../cards/AudioChip';

const BARS = 11;

export function AudioPrompt({ text }: { text: string }) {
  return (
    <View style={styles.row}>
      <AudioChip text={text} showSlow />
      <View style={styles.bars}>
        {Array.from({ length: BARS }, (_, i) => (
          <View
            key={i}
            style={[styles.bar, { height: 8 + ((i * 7) % 14) }]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    backgroundColor: tokens.panel,
    padding: 10,
  },
  bars: {
    flex: 1,
    height: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  bar: {
    width: 4,
    borderRadius: 999,
    backgroundColor: tokens.primary,
    opacity: 0.4,
  },
});
