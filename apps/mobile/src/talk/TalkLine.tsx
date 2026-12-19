import { Pressable, Text, View } from 'react-native';
import {
  chatLinesToRt,
  parsePtReply,
  tokens,
  type ChatLine,
  type RtSegment,
} from '@a-z-talkie/shared';
import { RichText } from '../lesson/RichText';
import { latinFont, uiFont } from '../ui/type';

export function linesFromReply(text: string): ChatLine[] {
  return parsePtReply(text);
}

export function TalkLine({
  text,
  lines,
  onPressPt,
  translations,
  openMeanings,
  centered,
  color,
}: {
  text?: string;
  lines?: ChatLine[];
  onPressPt?: (tl: string) => void;
  translations?: Record<string, string>;
  openMeanings?: Record<string, boolean>;
  centered?: boolean;
  color?: string;
}) {
  const ink = color ?? tokens.ink;
  const parsed = lines ?? (text ? parsePtReply(text) : []);
  if (!parsed.length && text?.trim()) {
    return (
      <Text
        style={[
          {
            fontSize: 16,
            color: ink,
            lineHeight: 24,
            textAlign: centered ? 'center' : undefined,
          },
          uiFont(),
        ]}
      >
        {text}
      </Text>
    );
  }
  return (
    <View style={{ gap: 8, alignItems: centered ? 'center' : undefined }}>
      {parsed.map((line, i) => {
        const rt: RtSegment[] = chatLinesToRt([line]);
        const pt = line.spans
          .filter((s) => s.kind === 'pt')
          .map((s) => s.text.trim())
          .filter(Boolean)
          .join(' ');
        const meaning = pt && openMeanings?.[pt] ? translations?.[pt] : null;
        return (
          <Pressable
            key={`${i}-${line.text.slice(0, 12)}`}
            onPress={pt && onPressPt ? () => onPressPt(pt) : undefined}
            disabled={!pt || !onPressPt}
            style={{ width: centered ? '100%' : undefined }}
          >
            <RichText
              segments={rt}
              style={{
                fontSize: line.kind === 'pt' ? 17 : 16,
                lineHeight: 24,
                color: ink,
                textAlign: centered ? 'center' : undefined,
                ...(line.kind === 'pt' ? latinFont : uiFont()),
              }}
            />
            {meaning ? (
              <Text
                style={[
                  {
                    marginTop: 4,
                    fontSize: 13,
                    color: tokens.inkMuted,
                    textAlign: centered ? 'center' : undefined,
                  },
                  uiFont(),
                ]}
              >
                {meaning}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}
