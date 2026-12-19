import { Text, type TextStyle } from 'react-native';

const LATIN = /([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9\s'’.,!?;:\-…]*)/g;

/** Isolate Portuguese/Latin runs so punctuation stays LTR inside RTL chat. */
export function MixedText({
  text,
  style,
}: {
  text: string;
  style?: TextStyle | TextStyle[];
}) {
  const parts = text.split(LATIN);
  return (
    <Text style={style}>
      {parts.map((part, i) => {
        if (!part) return null;
        if (/[A-Za-zÀ-ÿ]/.test(part)) {
          return (
            <Text key={`${i}-${part.slice(0, 8)}`} style={{ writingDirection: 'ltr' }}>
              {part}
            </Text>
          );
        }
        return <Text key={`${i}-${part.slice(0, 8)}`}>{part}</Text>;
      })}
    </Text>
  );
}
