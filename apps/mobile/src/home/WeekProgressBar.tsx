import { StyleSheet, View } from 'react-native';
import { tokens } from '@a-z-talkie/shared';

export function twoFillFractions(opts: {
  total: number;
  studied: number;
  mastered: number;
}): { mastered: number; studiedOnly: number } {
  const total = Math.max(0, opts.total);
  if (total <= 0) return { mastered: 0, studiedOnly: 0 };
  const mastered = Math.min(opts.mastered, opts.studied, total);
  const studied = Math.min(opts.studied, total);
  return {
    mastered: mastered / total,
    studiedOnly: Math.max(0, studied - mastered) / total,
  };
}

export function WeekProgressBar({
  total,
  studied,
  mastered,
}: {
  total: number;
  studied: number;
  mastered: number;
}) {
  const { mastered: m, studiedOnly: s } = twoFillFractions({
    total,
    studied,
    mastered,
  });
  return (
    <View style={styles.track}>
      {m > 0 ? <View style={[styles.mastered, { flex: m }]} /> : null}
      {s > 0 ? <View style={[styles.studied, { flex: s }]} /> : null}
      {m + s < 1 ? <View style={{ flex: 1 - m - s }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: 6,
    width: '100%',
    flexDirection: 'row',
    overflow: 'hidden',
    borderRadius: 999,
    backgroundColor: tokens.paperDeep,
  },
  mastered: { backgroundColor: tokens.primary, height: '100%' },
  studied: { backgroundColor: tokens.primaryFixed, height: '100%' },
});
