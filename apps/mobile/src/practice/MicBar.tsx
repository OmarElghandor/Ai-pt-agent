import { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { useMobileMic } from '../audio/useMobileMic';
import { Icon } from '../ui/Icon';
import { latinFont, uiFont } from '../ui/type';

const BAR_BASES = [8, 14, 20, 14, 9] as const;

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function MicBar({
  disabled,
  language = 'pt',
  sttPrompt,
  onBeforeStart,
  onTranscript,
  onError,
  onPreferType,
  preferTypeLabel,
  hideInlineError = false,
}: {
  disabled?: boolean;
  language?: string;
  sttPrompt?: string;
  onBeforeStart?: () => void;
  onTranscript: (text: string) => void;
  onError?: (key: string) => void;
  onPreferType: () => void;
  preferTypeLabel?: string;
  hideInlineError?: boolean;
}) {
  const { t } = useTranslation();
  const dotAnim = useRef(new Animated.Value(1)).current;

  const mic = useMobileMic({
    disabled,
    onBeforeStart,
    onTranscript: (text) => {
      onTranscript(text);
    },
    onError: (err) => {
      onError?.(err.key);
    },
  });

  useEffect(() => {
    if (mic.phase !== 'recording') {
      dotAnim.stopAnimation();
      dotAnim.setValue(1);
      return;
    }
    const loop = Animated.loop(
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
    loop.start();
    return () => loop.stop();
  }, [dotAnim, mic.phase]);

  const isPreparing = mic.phase === 'preparing';
  const isRecording = mic.phase === 'recording';
  const isTranscribing = mic.phase === 'transcribing';

  const label = isRecording
    ? t('practice.tapToSend')
    : isPreparing
      ? t('talk.preparingMic')
      : isTranscribing
        ? t('practice.transcribing')
        : t('practice.tapToTalk');

  return (
    <View style={styles.wrap}>
      {!hideInlineError && mic.error ? (
        <Pressable onPress={mic.clearError} style={styles.errorBanner}>
          <Text style={[styles.errorText, uiFont('semibold')]}>
            {t(mic.error.key)}
          </Text>
          {mic.error.canOpenSettings ? (
            <Pressable
              onPress={() => void Linking.openSettings()}
              style={styles.settingsBtn}
            >
              <Text style={[styles.settingsBtnText, uiFont('semibold')]}>
                {t('talk.openSettings')}
              </Text>
            </Pressable>
          ) : null}
        </Pressable>
      ) : null}

      {isRecording ? (
        <View style={styles.recordingStrip}>
          <View style={styles.timerRow}>
            <Animated.View style={[styles.dot, { opacity: dotAnim }]} />
            <Text style={[styles.timer, latinFont]}>
              {formatElapsed(mic.elapsedSec)}
            </Text>
          </View>
          <View style={styles.bars}>
            {BAR_BASES.map((base, idx) => {
              const height = Math.max(
                5,
                Math.round(base * (0.35 + mic.level * 1.4)),
              );
              return (
                <View
                  key={idx}
                  style={[
                    styles.bar,
                    {
                      height: Math.min(22, height),
                      backgroundColor:
                        idx % 2 === 0 ? tokens.danger : tokens.primary,
                    },
                  ]}
                />
              );
            })}
          </View>
          <Pressable
            onPress={mic.cancel}
            accessibilityLabel={t('talk.cancelRecording')}
            style={styles.cancelChip}
          >
            <Icon name="close" size={16} color={tokens.danger} />
            <Text style={[styles.cancelText, uiFont('semibold')]}>
              {t('talk.cancelRecording')}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <Pressable
        disabled={disabled || isTranscribing}
        onPress={() =>
          void mic.toggle({
            language,
            expectLang: 'pt',
            prompt: sttPrompt,
          })
        }
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{
          busy: isPreparing || isTranscribing,
          selected: isRecording,
        }}
        style={[
          styles.mic,
          isRecording && styles.micRecording,
          isTranscribing && styles.micBusy,
          (disabled || isTranscribing) && styles.micDisabled,
          isPreparing && styles.micPreparing,
        ]}
      >
        {isPreparing || isTranscribing ? (
          <View style={styles.micInner}>
            <ActivityIndicator color={tokens.paper} />
            <Text style={[styles.micLabel, uiFont('bold')]}>{label}</Text>
          </View>
        ) : (
          <View style={styles.micInner}>
            <Icon
              name={isRecording ? 'stop' : 'mic'}
              size={22}
              color={tokens.paper}
              fill
            />
            <Text style={[styles.micLabel, uiFont('bold')]}>{label}</Text>
          </View>
        )}
      </Pressable>

      <Pressable
        onPress={() => {
          mic.cancel();
          onPreferType();
        }}
        disabled={disabled || isTranscribing}
        style={styles.typeLink}
      >
        <Text style={[styles.typeLinkText, uiFont('semibold')]}>
          {preferTypeLabel ?? t('practice.typeInstead')}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8, alignItems: 'center', width: '100%' },
  errorBanner: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.attention,
    backgroundColor: tokens.attentionBg,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: tokens.warningText,
  },
  settingsBtn: {
    borderRadius: 999,
    backgroundColor: tokens.primary,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  settingsBtnText: {
    fontSize: 12,
    color: tokens.paper,
  },
  recordingStrip: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.danger,
    backgroundColor: tokens.card,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  timerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: tokens.danger,
  },
  timer: {
    fontSize: 12,
    color: tokens.danger,
    fontVariant: ['tabular-nums'],
  },
  bars: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 22,
  },
  bar: {
    width: 4,
    borderRadius: 2,
  },
  cancelChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: tokens.danger,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  cancelText: {
    fontSize: 12,
    color: tokens.danger,
  },
  mic: {
    minWidth: '100%',
    backgroundColor: tokens.primary,
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  micInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  micPreparing: { opacity: 0.85 },
  micRecording: { backgroundColor: tokens.danger },
  micBusy: { backgroundColor: tokens.primaryStrong },
  micDisabled: { opacity: 0.5 },
  micLabel: {
    color: tokens.paper,
    fontSize: 17,
  },
  typeLink: { paddingVertical: 6 },
  typeLinkText: { fontSize: 14, color: tokens.primary },
});
