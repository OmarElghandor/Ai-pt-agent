import { Text, type TextStyle } from 'react-native';
import { tokens } from '@a-z-talkie/shared';
import { latinFont } from '../ui/type';

/** Rule layout: highlight ending via nested Text (RN-safe). */
export function TlWithHighlight({
  tl,
  highlight,
  style,
}: {
  tl: string;
  highlight?: { start: number; end: number } | null;
  style?: TextStyle;
}) {
  if (
    !highlight ||
    highlight.start < 0 ||
    highlight.end <= highlight.start ||
    highlight.end > tl.length
  ) {
    return (
      <Text style={[latinFont, style, { writingDirection: 'ltr' }]}>{tl}</Text>
    );
  }
  const before = tl.slice(0, highlight.start);
  const mid = tl.slice(highlight.start, highlight.end);
  const after = tl.slice(highlight.end);
  return (
    <Text style={[latinFont, style, { writingDirection: 'ltr' }]}>
      {before}
      <Text style={{ fontWeight: '700', color: tokens.primary }}>{mid}</Text>
      {after}
    </Text>
  );
}
