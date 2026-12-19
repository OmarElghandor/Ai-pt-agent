import { Text, View, type TextStyle } from 'react-native';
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

const CHIP_GROUPS = new Set(['a', 'b', 'verb', 'neg']);

function chipStyle(group: string | undefined) {
  if (group === 'a') {
    return { backgroundColor: tokens.primary, color: tokens.paper };
  }
  if (group === 'b') {
    return { backgroundColor: tokens.groupB, color: tokens.paper };
  }
  if (group === 'verb') {
    return { backgroundColor: tokens.primaryTint, color: tokens.primaryStrong };
  }
  if (group === 'neg') {
    return { backgroundColor: tokens.attentionBg, color: tokens.danger };
  }
  return null;
}

export function RichText({
  segments,
  style,
  forceColor,
}: {
  segments: RtSegment[] | null | undefined;
  style?: TextStyle;
  forceColor?: string;
}) {
  if (!segments?.length) return null;
  const chips = segments.some((seg) => seg.group && CHIP_GROUPS.has(seg.group));

  const nodes = segments.map((seg, i) => {
    const chip = chipStyle(seg.group);
    const color =
      chip?.color ??
      forceColor ??
      (seg.group ? GROUP_COLOR[seg.group] ?? tokens.ink : (style?.color ?? tokens.ink));
    const text = (
      <Text
        key={`${i}-${seg.text.slice(0, 8)}`}
        style={{
          color,
          fontWeight: seg.bold || chip ? '700' : '400',
          textDecorationLine: seg.wrong ? 'line-through' : 'none',
          writingDirection: directionForRtLang(seg.lang),
          fontSize: style?.fontSize,
          lineHeight: style?.lineHeight,
        }}
      >
        {seg.text}
      </Text>
    );
    if (!chip) return text;
    return (
      <View
        key={`chip-${i}-${seg.text.slice(0, 8)}`}
        style={{
          backgroundColor: chip.backgroundColor,
          borderRadius: 8,
          paddingHorizontal: 6,
          paddingVertical: 1,
        }}
      >
        {text}
      </View>
    );
  });

  if (!chips) {
    return <Text style={style}>{nodes}</Text>;
  }

  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 4,
      }}
    >
      {nodes}
    </View>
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
