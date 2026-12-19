import { Text, type TextStyle } from 'react-native';
import { tokens } from '@a-z-talkie/shared';
import { latinFont } from '../ui/type';

export function TargetWord({
  tl,
  gender,
  size = 'md',
  nounTone = 'primary',
  style,
}: {
  tl: string;
  gender?: 'm' | 'f' | 'n';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  nounTone?: 'primary' | 'ink';
  style?: TextStyle;
}) {
  const fontSize = size === 'xl' ? 40 : size === 'lg' ? 24 : size === 'sm' ? 12 : 18;
  const nounColor = nounTone === 'ink' ? tokens.ink : tokens.primary;
  const m = tl.match(/^(o|a|os|as|um|uma)\s+(.+)$/i);
  if (!m) {
    return (
      <Text
        style={[
          latinFont,
          { fontSize, fontWeight: '600', color: nounColor, writingDirection: 'ltr' },
          style,
        ]}
      >
        {tl}
      </Text>
    );
  }
  const article = m[1]!;
  const rest = m[2]!;
  const artGender =
    gender ??
    (/^a|^uma/i.test(article) ? 'f' : /^o|^um/i.test(article) ? 'm' : 'n');
  const artColor =
    artGender === 'f'
      ? tokens.groupF
      : artGender === 'm'
        ? tokens.groupM
        : tokens.inkMuted;
  return (
    <Text
      style={[
        latinFont,
        { fontSize, fontWeight: '600', writingDirection: 'ltr' },
        style,
      ]}
    >
      <Text style={{ color: artColor }}>{article}</Text>
      <Text style={{ color: nounColor }}> {rest}</Text>
    </Text>
  );
}
