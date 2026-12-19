import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tokens } from '@a-z-talkie/shared';
import { Icon } from '../ui/Icon';

export function ChatDownArrow({
  dimmed,
  onPress,
  label,
}: {
  dimmed?: boolean;
  onPress: () => void;
  label: string;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        start: 0,
        end: 0,
        bottom: Math.max(24, insets.bottom + 8),
        alignItems: 'center',
      }}
    >
      <Pressable
        onPress={onPress}
        disabled={dimmed}
        accessibilityLabel={label}
        style={{
          width: 56,
          height: 56,
          borderRadius: 28,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: dimmed ? tokens.sand : tokens.primary,
          opacity: dimmed ? 0.6 : 1,
        }}
      >
        <Icon
          name="arrow_downward"
          size={24}
          color={dimmed ? tokens.inkMuted : tokens.paper}
        />
      </Pressable>
    </View>
  );
}
