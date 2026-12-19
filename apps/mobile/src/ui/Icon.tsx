import { Text, type StyleProp, type TextStyle } from 'react-native';
import { tokens } from '@a-z-talkie/shared';
import { fonts } from './fonts';

type Props = {
  /** Material Symbols ligature name, e.g. volume_up, bolt, lightbulb */
  name: string;
  size?: number;
  /** Fill 1 for active / selected states only */
  fill?: boolean;
  variant?: 'rounded' | 'outlined';
  color?: string;
  style?: StyleProp<TextStyle>;
};

/** Material Symbols — outline by default; fill only when active. */
export function Icon({
  name,
  size = 24,
  fill = false,
  color = tokens.ink,
  style,
}: Props) {
  return (
    <Text
      accessible={false}
      importantForAccessibility="no"
      style={[
        {
          fontFamily: fonts.icons,
          fontSize: size,
          lineHeight: size,
          color,
          width: size,
          height: size,
          textAlign: 'center',
          writingDirection: 'ltr',
          includeFontPadding: false,
          // RN 0.88 types omit this; native Text still accepts variable-font axes.
          ...({
            fontVariationSettings: fill
              ? "'FILL' 1, 'wght' 400, 'GRAD' 0, 'opsz' 24"
              : "'FILL' 0, 'wght' 400, 'GRAD' 0, 'opsz' 24",
          } as TextStyle),
        },
        style,
      ]}
    >
      {name}
    </Text>
  );
}
