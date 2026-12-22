import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Linking,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { useMobileMic, type MicPhase } from '../audio/useMobileMic';
import { Icon } from '../ui/Icon';
import { latinFont, uiFont } from '../ui/type';
import { stopTalkTts } from './tts';
import type { ChatUiMode } from './prefs';

type InputMode = 'voice' | 'text' | 'arabic';

const ACCENTS = [
  'à',
  'á',
  'â',
  'ã',
  'ç',
  'é',
  'ê',
  'í',
  'ó',
  'ô',
  'õ',
  'ú',
] as const;

const WAVE_BASES = [8, 14, 22, 16, 20, 12, 9] as const;
const ARABIC_RE = /[\u0600-\u06FF]/;

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function TalkComposer({
  layout,
  busy,
  disabled,
  hintBusy,
  fillText,
  onFillConsumed,
  onSend,
  onHint,
  onArabicSend,
  survival,
  sttLanguage = 'pt',
  expectLang = 'pt',
  autoDetectLanguage = false,
  showAccents = false,
  placeholder,
  onListeningChange,
  onVoiceStateChange,
}: {
  layout: ChatUiMode;
  busy?: boolean;
  disabled?: boolean;
  hintBusy?: boolean;
  fillText?: string | null;
  onFillConsumed?: () => void;
  onSend: (text: string, meta: { via: 'voice' | 'text' }) => void;
  onHint?: () => void;
  onArabicSend?: (text: string) => void;
  survival?: {
    onRepeat: () => void;
    onSlow: () => void;
    onMiss: () => void;
  };
  sttLanguage?: string;
  expectLang?: 'pt' | 'ar' | 'any';
  autoDetectLanguage?: boolean;
  showAccents?: boolean;
  placeholder?: string;
  onListeningChange?: (listening: boolean) => void;
  onVoiceStateChange?: (state: { phase: MicPhase; level: number }) => void;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<InputMode>(
    layout === 'chat' ? 'text' : 'voice',
  );
  const [draft, setDraft] = useState('');
  const [accentsOpen, setAccentsOpen] = useState(false);

  const pulseAnim = useRef(new Animated.Value(0)).current;
  const dotAnim = useRef(new Animated.Value(1)).current;

  const mic = useMobileMic({
    disabled: Boolean(disabled || busy),
    onBeforeStart: stopTalkTts,
    onTranscript: (text, channel) => {
      if (channel === 'arabic' && onArabicSend) {
        onArabicSend(text);
      } else {
        onSend(text, { via: 'voice' });
      }
    },
    onStateChange: ({ phase, level }) => {
      onListeningChange?.(phase === 'recording');
      onVoiceStateChange?.({ phase, level });
    },
  });

  const cancelMic = mic.cancel;

  useEffect(() => {
    cancelMic();
    setMode(layout === 'chat' ? 'text' : 'voice');
  }, [cancelMic, layout]);

  useEffect(() => {
    if (!fillText?.trim()) return;
    cancelMic();
    setDraft(fillText);
    setMode('text');
    onFillConsumed?.();
  }, [cancelMic, fillText, onFillConsumed]);

  useEffect(() => {
    if (mic.phase !== 'recording') {
      pulseAnim.stopAnimation();
      pulseAnim.setValue(0);
      dotAnim.stopAnimation();
      dotAnim.setValue(1);
      return;
    }

    const haloLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 900,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0,
          duration: 900,
          easing: Easing.in(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    const dotLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(dotAnim, {
          toValue: 0.3,
          duration: 600,
          useNativeDriver: true,
        }),
        Animated.timing(dotAnim, {
          toValue: 1,
          duration: 600,
          useNativeDriver: true,
        }),
      ]),
    );
    haloLoop.start();
    dotLoop.start();
    return () => {
      haloLoop.stop();
      dotLoop.stop();
    };
  }, [dotAnim, mic.phase, pulseAnim]);

  function primaryMicOpts() {
    return {
      language: autoDetectLanguage ? undefined : sttLanguage,
      expectLang: autoDetectLanguage ? ('any' as const) : expectLang,
      channel: 'default' as const,
    };
  }

  function arabicMicOpts() {
    return {
      language: 'ar',
      expectLang: 'ar' as const,
      channel: 'arabic' as const,
    };
  }

  function sendDraft() {
    const text = draft.trim();
    if (!text || busy || disabled) return;
    setDraft('');
    if (onArabicSend && (mode === 'arabic' || ARABIC_RE.test(text))) {
      onArabicSend(text);
    } else {
      onSend(text, { via: 'text' });
    }
  }

  function switchToTextMode(next: 'text' | 'arabic') {
    cancelMic();
    setMode(next);
  }

  function switchToVoiceAndStart() {
    setMode('voice');
    if (!disabled && !busy && mic.phase === 'idle') {
      void mic.start(primaryMicOpts());
    }
  }

  const locked = Boolean(disabled || busy);
  const isPreparing = mic.phase === 'preparing';
  const isRecording = mic.phase === 'recording';
  const isTranscribing = mic.phase === 'transcribing';
  const isArabicRecording = isRecording && mic.channel === 'arabic';
  const isDefaultRecording = isRecording && mic.channel !== 'arabic';

  const haloScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.32],
  });
  const haloOpacity = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.35, 0],
  });

  const statusStrip =
    mic.phase === 'preparing' ? (
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          borderRadius: 14,
          borderWidth: 1,
          borderColor: tokens.line,
          backgroundColor: tokens.card,
          paddingHorizontal: 14,
          paddingVertical: 10,
        }}
      >
        <ActivityIndicator size="small" color={tokens.primary} />
        <Text style={[{ fontSize: 13, color: tokens.inkMuted }, uiFont('semibold')]}>
          {t('talk.preparingMic')}
        </Text>
      </View>
    ) : mic.phase === 'recording' ? (
      <View
        style={{
          gap: 8,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: tokens.danger,
          backgroundColor: tokens.card,
          paddingHorizontal: 14,
          paddingVertical: 10,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              borderRadius: 999,
              backgroundColor: tokens.panel,
              paddingHorizontal: 10,
              paddingVertical: 4,
            }}
          >
            <Animated.View
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: tokens.danger,
                opacity: dotAnim,
              }}
            />
            <Text
              style={[
                {
                  fontSize: 12,
                  color: tokens.danger,
                  fontVariant: ['tabular-nums'],
                },
                latinFont,
              ]}
            >
              {formatElapsed(mic.elapsedSec)}
            </Text>
          </View>

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              height: 28,
            }}
          >
            {WAVE_BASES.map((base, idx) => {
              const barHeight = Math.max(
                6,
                Math.round(base * (0.35 + mic.level * 1.4)),
              );
              return (
                <View
                  key={idx}
                  style={{
                    width: 4,
                    height: Math.min(28, barHeight),
                    borderRadius: 2,
                    backgroundColor:
                      idx % 2 === 0 ? tokens.danger : tokens.primary,
                  }}
                />
              );
            })}
          </View>
        </View>

        <Text
          style={[
            { fontSize: 12, color: tokens.ink, textAlign: 'center' },
            uiFont('semibold'),
          ]}
        >
          {isArabicRecording
            ? t('talk.recordingArabicTapToSend')
            : t('talk.recordingTapToSend')}
        </Text>
      </View>
    ) : mic.phase === 'transcribing' ? (
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          borderRadius: 14,
          borderWidth: 1,
          borderColor: tokens.line,
          backgroundColor: tokens.primaryTint,
          paddingHorizontal: 14,
          paddingVertical: 10,
        }}
      >
        <ActivityIndicator size="small" color={tokens.primaryStrong} />
        <Text
          style={[
            { fontSize: 13, color: tokens.primaryStrong },
            uiFont('semibold'),
          ]}
        >
          {t('practice.transcribing')}
        </Text>
      </View>
    ) : null;

  const errorBanner = mic.error ? (
    <Pressable
      onPress={mic.clearError}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: tokens.attention,
        backgroundColor: tokens.attentionBg,
        paddingHorizontal: 12,
        paddingVertical: 9,
      }}
    >
      <Text
        style={[
          { flex: 1, fontSize: 13, color: tokens.warningText },
          uiFont('semibold'),
        ]}
      >
        {t(mic.error.key)}
      </Text>
      {mic.error.canOpenSettings ? (
        <Pressable
          onPress={() => void Linking.openSettings()}
          style={{
            borderRadius: 999,
            backgroundColor: tokens.primary,
            paddingHorizontal: 10,
            paddingVertical: 6,
          }}
        >
          <Text
            style={[{ fontSize: 12, color: tokens.paper }, uiFont('semibold')]}
          >
            {t('talk.openSettings')}
          </Text>
        </Pressable>
      ) : null}
    </Pressable>
  ) : null;

  return (
    <View
      style={{
        borderTopWidth: 1,
        borderTopColor: tokens.divider,
        backgroundColor: tokens.paper,
        paddingHorizontal: 12,
        paddingTop: 8,
        paddingBottom: 12,
        gap: 8,
      }}
    >
      {survival ? (
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'center',
            gap: 8,
            flexWrap: 'wrap',
            opacity: isRecording || isPreparing ? 0.4 : 1,
          }}
          pointerEvents={isRecording || isPreparing ? 'none' : 'auto'}
        >
          {(
            [
              ['repeat', t('talk.repeatLine'), survival.onRepeat],
              ['slow', t('talk.slower'), survival.onSlow],
              ['miss', t('talk.didntUnderstand'), survival.onMiss],
            ] as const
          ).map(([id, label, fn]) => (
            <Pressable
              key={id}
              disabled={locked}
              onPress={fn}
              style={{
                borderRadius: 999,
                borderWidth: 1,
                borderColor: tokens.line,
                paddingHorizontal: 10,
                paddingVertical: 6,
                backgroundColor: tokens.card,
              }}
            >
              <Text style={[{ fontSize: 13, color: tokens.ink }, latinFont]}>
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {onHint && !isRecording ? (
        <Pressable
          disabled={locked || hintBusy || isTranscribing}
          onPress={onHint}
          style={{
            alignSelf: 'center',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: tokens.line,
            backgroundColor: tokens.card,
            paddingHorizontal: 12,
            paddingVertical: 8,
            opacity: locked || hintBusy || isTranscribing ? 0.5 : 1,
          }}
        >
          <Icon name="lightbulb" size={18} color={tokens.primary} />
          <Text style={[{ fontSize: 13, color: tokens.ink }, uiFont()]}>
            {t('talk.helpReply')}
          </Text>
        </Pressable>
      ) : null}

      {errorBanner}
      {statusStrip}

      {mode === 'text' || mode === 'arabic' ? (
        <View style={{ gap: 8 }}>
          {showAccents && mode === 'text' && accentsOpen ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {ACCENTS.map((a) => (
                <Pressable
                  key={a}
                  onPress={() => setDraft((prev) => prev + a)}
                  style={{
                    minWidth: 32,
                    height: 32,
                    borderRadius: 8,
                    backgroundColor: tokens.panel,
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingHorizontal: 6,
                  }}
                >
                  <Text style={[{ fontSize: 14, color: tokens.ink }, latinFont]}>
                    {a}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            {showAccents && mode === 'text' ? (
              <Pressable
                onPress={() => setAccentsOpen((v) => !v)}
                accessibilityLabel="ã"
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: accentsOpen ? tokens.primaryTint : tokens.panel,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={[{ fontSize: 14, color: tokens.ink }, latinFont]}>
                  ã
                </Text>
              </Pressable>
            ) : null}
            <TextInput
              value={draft}
              onChangeText={setDraft}
              editable={!locked}
              placeholder={
                mode === 'arabic'
                  ? t('talk.askArabic')
                  : placeholder ?? t('talk.typePlaceholder')
              }
              placeholderTextColor={tokens.meta}
              onSubmitEditing={sendDraft}
              style={{
                flex: 1,
                borderWidth: 1,
                borderColor: tokens.line,
                backgroundColor: tokens.input,
                borderRadius: 16,
                paddingHorizontal: 12,
                paddingVertical: 10,
                fontSize: 16,
                color: tokens.ink,
              }}
            />
            <Pressable
              disabled={locked || !draft.trim()}
              onPress={sendDraft}
              style={{
                backgroundColor: tokens.primary,
                borderRadius: 12,
                paddingHorizontal: 14,
                paddingVertical: 12,
                opacity: locked || !draft.trim() ? 0.5 : 1,
              }}
            >
              <Text style={[{ color: tokens.paper }, uiFont('semibold')]}>
                {t('talk.send')}
              </Text>
            </Pressable>
            <Pressable
              disabled={locked || isTranscribing}
              onPress={switchToVoiceAndStart}
              accessibilityLabel={t('talk.tapToSpeak')}
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: tokens.primaryTint,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: locked || isTranscribing ? 0.5 : 1,
              }}
            >
              <Icon name="mic" size={22} color={tokens.primary} />
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={{ gap: 6 }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-end',
              justifyContent: 'center',
              gap: 18,
            }}
          >
            {isRecording || isPreparing ? (
              <Pressable
                onPress={mic.cancel}
                accessibilityLabel={t('talk.cancelRecording')}
                style={{ alignItems: 'center', gap: 4 }}
              >
                <View
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 26,
                    borderWidth: 1,
                    borderColor: tokens.danger,
                    backgroundColor: tokens.card,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name="close" size={22} color={tokens.danger} />
                </View>
                <Text
                  style={[
                    { fontSize: 10, color: tokens.danger, textAlign: 'center' },
                    uiFont('semibold'),
                  ]}
                >
                  {t('talk.cancelRecording')}
                </Text>
              </Pressable>
            ) : onArabicSend ? (
              <Pressable
                disabled={locked || isTranscribing}
                onPress={() => switchToTextMode('text')}
                accessibilityLabel={t('talk.keyboard')}
                style={{ alignItems: 'center', gap: 4 }}
              >
                <View
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 26,
                    backgroundColor: tokens.panel,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name="keyboard" size={22} color={tokens.ink} />
                </View>
                <Text
                  style={[
                    { fontSize: 10, color: tokens.inkMuted, textAlign: 'center' },
                    uiFont(),
                  ]}
                >
                  {t('talk.keyboard')}
                </Text>
              </Pressable>
            ) : (
              <View style={{ width: 52, height: 52 }} />
            )}

            <View
              style={{
                width: 88,
                height: 88,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {isDefaultRecording ? (
                <Animated.View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    width: 76,
                    height: 76,
                    borderRadius: 38,
                    backgroundColor: tokens.danger,
                    opacity: haloOpacity,
                    transform: [{ scale: haloScale }],
                  }}
                />
              ) : null}
              <Pressable
                disabled={locked || isTranscribing}
                onPress={() => {
                  if (isArabicRecording) {
                    void mic.stop();
                  } else {
                    void mic.toggle(primaryMicOpts());
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel={
                  isRecording
                    ? t('talk.recordingTapToSend')
                    : isPreparing
                      ? t('talk.preparingMic')
                      : isTranscribing
                        ? t('practice.transcribing')
                        : t('talk.tapToSpeak')
                }
                accessibilityState={{
                  busy: isPreparing || isTranscribing,
                  selected: isDefaultRecording,
                }}
                style={{
                  width: 76,
                  height: 76,
                  borderRadius: 38,
                  backgroundColor: isDefaultRecording
                    ? tokens.danger
                    : isTranscribing
                      ? tokens.primaryStrong
                      : tokens.primary,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: locked ? 0.5 : isPreparing ? 0.85 : 1,
                }}
              >
                {isPreparing || isTranscribing ? (
                  <ActivityIndicator color={tokens.paper} />
                ) : (
                  <Icon
                    name={isDefaultRecording ? 'stop' : 'mic'}
                    size={32}
                    color={tokens.paper}
                    fill
                  />
                )}
              </Pressable>
            </View>

            {onArabicSend ? (
              <Pressable
                disabled={locked || isTranscribing}
                onPress={() => void mic.toggle(arabicMicOpts())}
                accessibilityRole="button"
                accessibilityLabel={
                  isArabicRecording
                    ? t('talk.recordingArabicTapToSend')
                    : t('talk.askArabic')
                }
                accessibilityState={{
                  selected: isArabicRecording,
                }}
                style={{ alignItems: 'center', gap: 4 }}
              >
                <View
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 26,
                    borderWidth: isArabicRecording ? 2 : 0,
                    borderColor: isArabicRecording
                      ? tokens.attention
                      : 'transparent',
                    backgroundColor: isArabicRecording
                      ? tokens.attentionBg
                      : tokens.panel,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon
                    name={isArabicRecording ? 'stop' : 'chat_bubble'}
                    size={22}
                    color={isArabicRecording ? tokens.danger : tokens.ink}
                    fill={isArabicRecording}
                  />
                </View>
                <Text
                  style={[
                    {
                      fontSize: 10,
                      color: isArabicRecording
                        ? tokens.warningText
                        : tokens.inkMuted,
                      textAlign: 'center',
                      maxWidth: 72,
                    },
                    uiFont(isArabicRecording ? 'semibold' : 'regular'),
                  ]}
                >
                  {t('talk.askArabic')}
                </Text>
              </Pressable>
            ) : (
              <Pressable
                disabled={locked || isTranscribing}
                onPress={() => switchToTextMode('text')}
                accessibilityLabel={t('talk.openType')}
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 26,
                  backgroundColor: tokens.panel,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="keyboard" size={22} color={tokens.ink} />
              </Pressable>
            )}
          </View>

          {mic.phase === 'idle' ? (
            <Text
              style={[
                { fontSize: 11, color: tokens.inkMuted, textAlign: 'center' },
                uiFont(),
              ]}
            >
              {t('talk.tapToSpeak')}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
}
