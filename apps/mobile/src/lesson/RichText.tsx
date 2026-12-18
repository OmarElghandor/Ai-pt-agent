import { Text, type TextStyle } from 'react-native';
import { tokens, directionForRtLang, type RtSegment } from '@a-z-talkie/shared';

const GROUP_COLOR: Record<string, string> = {
  a: tokens.primary,
  b: tokens.primaryStrong,
  c: tokens.attention,
  m: tokens.primary,
  f: tokens.primary,
  verb: tokens.primaryStrong,
  prep: tokens.meta,
  pron: tokens.inkMuted,
  neg: tokens.danger,
  neutral: tokens.ink,
};

export function RichText({
  segments,
  style,
}: {
  segments: RtSegment[] | null | undefined;
  style?: TextStyle;
}) {
  if (!segments?.length) return null;
  return (
    <Text style={style}>
      {segments.map((seg, i) => (
        <Text
          key={`${i}-${seg.text.slice(0, 8)}`}
          style={{
            color: seg.group ? GROUP_COLOR[seg.group] ?? tokens.ink : tokens.ink,
            fontWeight: seg.bold ? '700' : '400',
            textDecorationLine: seg.wrong ? 'line-through' : 'none',
            writingDirection: directionForRtLang(seg.lang),
          }}
        >
          {seg.text}
        </Text>
      ))}
    </Text>
  );
}

/** Best-effort plain string from unknown pack fields (string | rt). */
export function asPlain(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value
      .map((s) =>
        s && typeof s === 'object' && 'text' in s
          ? String((s as { text: unknown }).text)
          : '',
      )
      .join('');
  }
  return '';
}
