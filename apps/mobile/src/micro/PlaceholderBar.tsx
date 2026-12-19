import { View } from 'react-native';
import { tokens } from '@a-z-talkie/shared';

/** Solid placeholder — hidden text is not rendered. */
export function PlaceholderBar({
  widthCh = 12,
  onPrimary = false,
}: {
  widthCh?: number;
  onPrimary?: boolean;
}) {
  return (
    <View
      style={{
        height: 12,
        width: Math.max(24, widthCh * 8),
        borderRadius: 6,
        backgroundColor: onPrimary ? tokens.primaryFixed : tokens.nested,
      }}
    />
  );
}
