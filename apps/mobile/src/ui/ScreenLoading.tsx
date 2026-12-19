import { StyleSheet, Text, View } from 'react-native';
import { tokens } from '@a-z-talkie/shared';
import { TalkieSpinner } from './TalkieSpinner';
import { fonts } from './fonts';

type Props = {
  label?: string;
  fullScreen?: boolean;
  spinnerSize?: number;
};

/** Centered Talkie spinner for page-level loading states. */
export function ScreenLoading({
  label,
  fullScreen = true,
  spinnerSize = 96,
}: Props) {
  return (
    <View
      style={[styles.root, fullScreen ? styles.full : null]}
      accessibilityRole="progressbar"
      accessibilityState={{ busy: true }}
    >
      <TalkieSpinner size={spinnerSize} decorative={Boolean(label)} />
      {label ? <Text style={styles.label}>{label}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingHorizontal: 16,
    backgroundColor: tokens.paper,
  },
  full: { flex: 1, width: '100%' },
  label: {
    maxWidth: 280,
    textAlign: 'center',
    fontFamily: fonts.arabic,
    fontSize: 14,
    color: tokens.inkMuted,
  },
});
