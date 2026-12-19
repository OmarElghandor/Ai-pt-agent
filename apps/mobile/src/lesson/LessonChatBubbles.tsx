import { Pressable, Text, View } from 'react-native';
import { tokens } from '@a-z-talkie/shared';
import { uiFont } from '../ui/type';
import { NourAvatar } from './NourAvatar';
import { MixedText } from './MixedText';

export function TypingIndicator() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
      <NourAvatar />
      <View
        style={{
          borderRadius: 16,
          borderTopStartRadius: 4,
          borderWidth: 1,
          borderColor: tokens.primaryTint,
          backgroundColor: tokens.primaryTint,
          paddingHorizontal: 16,
          paddingVertical: 12,
          flexDirection: 'row',
          gap: 4,
        }}
      >
        {[0, 1, 2].map((i) => (
          <View
            key={i}
            style={{
              width: 6,
              height: 6,
              borderRadius: 3,
              backgroundColor: tokens.inkMuted,
              opacity: 0.7,
            }}
          />
        ))}
      </View>
    </View>
  );
}

export function NourBubbleGroup({
  lines,
  showAvatar = true,
}: {
  lines: string[];
  showAvatar?: boolean;
}) {
  if (!lines.length) return null;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
        maxWidth: '92%',
      }}
    >
      {showAvatar ? <NourAvatar /> : <View style={{ width: 36, height: 36 }} />}
      <View style={{ maxWidth: '82%', gap: 6 }}>
        {lines.map((text, i) => (
          <View
            key={`${i}-${text.slice(0, 12)}`}
            style={{
              borderRadius: 16,
              borderTopStartRadius: 4,
              borderWidth: 1,
              borderColor: tokens.primaryTint,
              backgroundColor: tokens.primaryTint,
              paddingHorizontal: 16,
              paddingVertical: 10,
            }}
          >
            <MixedText
              text={text}
              style={[
                { fontSize: 15, lineHeight: 22, color: tokens.ink },
                uiFont(),
              ]}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

export function LearnerChipBubble({ text }: { text: string }) {
  return (
    <View style={{ alignItems: 'flex-end' }}>
      <View
        style={{
          borderRadius: 16,
          borderTopEndRadius: 4,
          borderWidth: 1,
          borderColor: tokens.line,
          backgroundColor: tokens.card,
          paddingHorizontal: 16,
          paddingVertical: 8,
        }}
      >
        <MixedText
          text={text}
          style={[{ fontSize: 14, color: tokens.ink }, uiFont()]}
        />
      </View>
    </View>
  );
}

export function LearnerAnswerBubble({
  text,
  result,
  nearMiss,
}: {
  text: string;
  result?: string;
  nearMiss?: boolean;
}) {
  return (
    <View style={{ alignItems: 'flex-start', gap: 4 }}>
      <View
        style={{
          maxWidth: '85%',
          borderRadius: 22,
          borderBottomStartRadius: 6,
          backgroundColor: tokens.primary,
          paddingHorizontal: 16,
          paddingVertical: 12,
        }}
      >
        <Text
          style={[
            { fontSize: 15, color: tokens.paper, writingDirection: 'ltr' },
            uiFont(),
          ]}
        >
          {text}
        </Text>
      </View>
      {result ? (
        <Text
          style={[
            {
              fontSize: 14,
              color: nearMiss ? tokens.attention : tokens.success,
            },
            uiFont(),
          ]}
        >
          {result}
        </Text>
      ) : null}
    </View>
  );
}

export function ReplyChips({
  chips,
  onPick,
}: {
  chips: Array<{ id: string; label: string }>;
  onPick: (chip: { id: string; label: string }) => void;
}) {
  if (!chips.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4 }}>
      {chips.map((chip, i) => {
        const primary = i === 0;
        return (
          <Pressable
            key={chip.id}
            onPress={() => onPick(chip)}
            style={{
              borderRadius: 999,
              paddingHorizontal: 16,
              paddingVertical: primary ? 8 : 6,
              backgroundColor: primary ? tokens.primary : tokens.card,
              borderWidth: primary ? 0 : 1,
              borderColor: tokens.line,
            }}
          >
            <MixedText
              text={chip.label}
              style={[
                {
                  fontSize: 14,
                  color: primary ? tokens.paper : tokens.ink,
                },
                uiFont(primary ? 'semibold' : 'regular'),
              ]}
            />
          </Pressable>
        );
      })}
    </View>
  );
}
