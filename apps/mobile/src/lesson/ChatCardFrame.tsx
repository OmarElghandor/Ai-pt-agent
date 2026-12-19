import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { tokens } from '@a-z-talkie/shared';

export function ChatCardFrame({
  children,
  style,
}: {
  children: ReactNode;
  style?: ViewStyle;
}) {
  return (
    <View
      style={[
        {
          width: '100%',
          overflow: 'hidden',
          borderRadius: 28,
          borderWidth: 1,
          borderColor: tokens.line,
          backgroundColor: tokens.card,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
