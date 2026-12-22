import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, Pressable, Text, View } from 'react-native';
import { tokens, type ChatLine } from '@a-z-talkie/shared';
import type { MicPhase } from '../audio/useMobileMic';
import { Icon } from '../ui/Icon';
import { uiFont } from '../ui/type';
import { TalkLine } from './TalkLine';

const ORB_BAR_BASES = [10, 18, 26, 20, 14, 24, 14] as const;

export function VoiceStage({
  lines,
  listening,
  micPhase,
  micLevel = 0,
  listeningLabel,
  transcribingLabel,
  streaming,
  streamingLabel,
  emptySlot,
  footer,
  translations,
  openMeanings,
  onPressPt,
  translationText,
  translationOpen,
  onToggleTranslation,
  showTranslationLabel,
  hideTranslationLabel,
  onPlayAudio,
  listenLabel,
}: {
  lines: ChatLine[];
  listening?: boolean;
  micPhase?: MicPhase;
  micLevel?: number;
  listeningLabel?: string;
  transcribingLabel?: string;
  streaming?: boolean;
  streamingLabel?: string;
  emptySlot?: ReactNode;
  footer?: ReactNode;
  translations?: Record<string, string>;
  openMeanings?: Record<string, boolean>;
  onPressPt?: (tl: string) => void;
  translationText?: string | null;
  translationOpen?: boolean;
  onToggleTranslation?: () => void;
  showTranslationLabel?: string;
  hideTranslationLabel?: string;
  onPlayAudio?: () => void;
  listenLabel?: string;
}) {
  const isRecording = Boolean(listening || micPhase === 'recording');
  const isPreparing = micPhase === 'preparing';
  const isTranscribing = micPhase === 'transcribing';

  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!isRecording) {
      pulse.stopAnimation();
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 850,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 850,
          easing: Easing.in(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [isRecording, pulse]);

  const haloScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.24],
  });
  const haloOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.35, 0],
  });

  const captions = lines.slice(-3);
  const showActions =
    captions.length > 0 &&
    !streaming &&
    Boolean(onPlayAudio || (translationText && onToggleTranslation));

  const orbBg = isRecording
    ? tokens.danger
    : isTranscribing
      ? tokens.primaryStrong
      : tokens.primary;

  const statusPillLabel = isRecording
    ? listeningLabel
    : isTranscribing
      ? transcribingLabel
      : null;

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
            width: 176,
            height: 176,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {isRecording ? (
            <Animated.View
              pointerEvents="none"
              style={{
                position: 'absolute',
                width: 148,
                height: 148,
                borderRadius: 74,
                backgroundColor: tokens.danger,
                opacity: haloOpacity,
                transform: [{ scale: haloScale }],
              }}
            />
          ) : null}
          <View
            style={{
              width: 148,
              height: 148,
              borderRadius: 74,
              backgroundColor: orbBg,
              borderWidth: isRecording ? 4 : isPreparing ? 2 : 0,
              borderColor: isRecording
                ? tokens.attentionBg
                : tokens.primaryTint,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: isPreparing ? 0.85 : 1,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                gap: 5,
                alignItems: 'center',
                height: 64,
              }}
            >
              {ORB_BAR_BASES.map((base, i) => {
                const levelScale = isRecording
                  ? 0.55 + Math.max(0, Math.min(1, micLevel)) * 1.45
                  : isTranscribing
                    ? 0.7
                    : 1;
                const height = Math.min(60, Math.max(8, Math.round(base * levelScale)));
                return (
                  <View
                    key={i}
                    style={{
                      width: 5,
                      height,
                      borderRadius: 3,
                      backgroundColor: tokens.paper,
                      opacity: isTranscribing ? 0.75 : 1,
                    }}
                  />
                );
              })}
            </View>
          </View>
        </View>

        {statusPillLabel ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: isRecording ? tokens.danger : tokens.line,
              backgroundColor: isRecording
                ? tokens.card
                : tokens.primaryTint,
              paddingHorizontal: 12,
              paddingVertical: 5,
            }}
          >
            {isRecording ? (
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: tokens.danger,
                }}
              />
            ) : null}
            <Text
              style={[
                {
                  fontSize: 12,
                  color: isRecording ? tokens.danger : tokens.primaryStrong,
                },
                uiFont('semibold'),
              ]}
            >
              {statusPillLabel}
            </Text>
          </View>
        ) : null}

        {streaming && !captions.length && streamingLabel ? (
          <Text
            style={[
              { fontSize: 13, color: tokens.inkMuted, textAlign: 'center' },
              uiFont(),
            ]}
          >
            {streamingLabel}
          </Text>
        ) : null}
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
        {showActions ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
            }}
          >
            {onPlayAudio ? (
              <Pressable
                onPress={onPlayAudio}
                accessibilityLabel={listenLabel ?? 'استمع'}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: tokens.primaryTint,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="volume_up" size={20} color={tokens.primary} />
              </Pressable>
            ) : null}
            {translationText && onToggleTranslation ? (
              <Pressable
                onPress={onToggleTranslation}
                accessibilityLabel={
                  translationOpen ? hideTranslationLabel : showTranslationLabel
                }
                accessibilityState={{ selected: Boolean(translationOpen) }}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: translationOpen
                    ? tokens.panel
                    : 'transparent',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="translate" size={20} color={tokens.primary} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {translationOpen && translationText ? (
          <View
            style={{
              width: '100%',
              maxWidth: 352,
              borderTopWidth: 1,
              borderTopColor: tokens.divider,
              paddingTop: 8,
            }}
          >
            <TalkLine text={translationText} centered color={tokens.inkMuted} />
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
