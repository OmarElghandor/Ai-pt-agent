import { type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { tokens } from '@a-z-talkie/shared';
import { latinFont } from '../ui/type';

export function CoachAvatar() {
  return (
    <View style={styles.avatar} accessibilityElementsHidden>
      <Text style={styles.az}>AZ</Text>
    </View>
  );
}

export function CoachMessage({ children }: { children: ReactNode }) {
  return (
    <View style={styles.row}>
      <CoachAvatar />
      <View style={styles.body}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: tokens.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  az: {
    ...latinFont,
    color: tokens.paper,
    fontSize: 11,
    fontWeight: '700',
  },
  body: { flex: 1, maxWidth: '85%' },
});
