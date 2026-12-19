import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';
import { chatLinesToRt, parsePtReply } from '@a-z-talkie/shared';
import { RichText } from '../lesson/RichText';

/** Mixed Arabic + target language via rich text. Never concatenate. */
export function MixedLine({
  text,
  style,
}: {
  text: string;
  style?: StyleProp<TextStyle>;
}) {
  const flat = StyleSheet.flatten(style) ?? undefined;
  const segs = chatLinesToRt(parsePtReply(text));
  if (!segs.length) return <Text style={flat}>{text}</Text>;
  return <RichText segments={segs} style={flat} />;
}
