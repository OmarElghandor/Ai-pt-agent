import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { tokens, type ChatLine } from '@a-z-talkie/shared';
import { TalkLine } from './TalkLine';
import { uiFont } from '../ui/type';

export function VoiceStage({
  lines,
  listening,
  emptySlot,
  footer,
  translations,
  openMeanings,
  onPressPt,
}: {
  lines: ChatLine[];
  listening?: boolean;
  emptySlot?: ReactNode;
  footer?: ReactNode;
  translations?: Record<string, string>;
  openMeanings?: Record<string, boolean>;
  onPressPt?: (tl: string) => void;
}) {
  const captions = lines.slice(-3);
  return (
    <View
      style={{
        flex: 1,
        paddingHorizontal: 16,
        paddingVertical: 12,
      }}
    >
      {lines.length ? null : emptySlot}
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
        }}
      >
        <View
          style={{
            width: 148,
            height: 148,
            borderRadius: 74,
            backgroundColor: tokens.primary,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: listening ? 0.85 : 1,
          }}
        >
          <View style={{ flexDirection: 'row', gap: 5, alignItems: 'flex-end' }}>
            {[10, 18, 26, 18, 12, 22, 14].map((h, i) => (
              <View
                key={i}
                style={{
                  width: 4,
                  height: listening ? h + 8 : h,
                  borderRadius: 2,
                  backgroundColor: tokens.paper,
                }}
              />
            ))}
          </View>
        </View>
        {captions.length ? (
          <View style={{ width: '100%', maxWidth: 352, gap: 8 }}>
            <TalkLine
              lines={captions}
              translations={translations}
              openMeanings={openMeanings}
              onPressPt={onPressPt}
              centered
            />
          </View>
        ) : null}
        {footer ? (
          <View style={{ width: '100%', maxWidth: 352 }}>{footer}</View>
        ) : null}
      </View>
    </View>
  );
}

export function StarterChips({
  labels,
  disabled,
  onPick,
}: {
  labels: string[];
  disabled?: boolean;
  onPick: (text: string) => void;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: 8,
        marginTop: 16,
      }}
    >
      {labels.map((label) => (
        <Pressable
          key={label}
          disabled={disabled}
          onPress={() => onPick(label)}
          style={{
            borderRadius: 999,
            borderWidth: 1,
            borderColor: tokens.line,
            backgroundColor: tokens.card,
            paddingHorizontal: 12,
            paddingVertical: 8,
          }}
        >
          <Text style={[{ fontSize: 13, color: tokens.ink }, uiFont()]}>
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
