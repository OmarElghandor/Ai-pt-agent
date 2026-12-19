import { View } from 'react-native';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';
import { tokens } from '@a-z-talkie/shared';

/** Watercolour Nour portrait — same SVG as web `/v2/nour-avatar.svg`. */
export function NourAvatar({ size = 36 }: { size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: tokens.line,
        backgroundColor: tokens.primaryTint,
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 96 96">
        <Circle cx="48" cy="48" r="48" fill={tokens.primaryTint} />
        <Circle cx="48" cy="40" r="18" fill={tokens.attentionBg} />
        <Ellipse cx="48" cy="78" rx="28" ry="22" fill={tokens.primaryStrong} />
        <Path
          d="M22 38c4-16 20-24 26-24s22 8 26 24c-6-4-14-6-26-6s-20 2-26 6z"
          fill={tokens.ink}
        />
        <Circle cx="40" cy="40" r="2.5" fill={tokens.ink} />
        <Circle cx="56" cy="40" r="2.5" fill={tokens.ink} />
        <Path
          d="M42 50c2 3 10 3 12 0"
          stroke={tokens.groupF}
          strokeWidth="2"
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}
