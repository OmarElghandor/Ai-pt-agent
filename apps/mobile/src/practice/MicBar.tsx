import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { MicRecorder } from '../audio/recorder';

type Phase = 'idle' | 'recording' | 'busy';

export function MicBar({
  disabled,
  language = 'pt',
  sttPrompt,
  onTranscript,
  onError,
  onPreferType,
  preferTypeLabel,
}: {
  disabled?: boolean;
  language?: string;
  sttPrompt?: string;
  onTranscript: (text: string) => void;
  onError: (key: string) => void;
  onPreferType: () => void;
  preferTypeLabel?: string;
}) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>('idle');
  const recorderRef = useRef<MicRecorder | null>(null);

  async function start() {
    if (disabled || phase !== 'idle') return;
    const rec = new MicRecorder({
      language,
      expectLang: 'pt',
      prompt: sttPrompt,
    });
    recorderRef.current = rec;
    try {
      await rec.start();
      setPhase('recording');
    } catch {
      recorderRef.current = null;
      onError('practice.micDenied');
    }
  }

  async function stop() {
    const rec = recorderRef.current;
    if (!rec || phase !== 'recording') return;
    setPhase('busy');
    recorderRef.current = null;
    try {
      const result = await rec.stopAndTranscribe();
      if (!result.ok) {
        const key =
          result.kind === 'too_short'
            ? 'practice.tooShort'
            : result.kind === 'unclear'
              ? 'practice.unclear'
              : result.kind === 'arabic'
                ? 'practice.arabicHeard'
                : result.kind === 'permission'
                  ? 'practice.micDenied'
                  : 'practice.sttError';
        onError(key);
        setPhase('idle');
        return;
      }
      onTranscript(result.text);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      onError(msg === 'LIMIT_REACHED' ? 'errors.LIMIT_REACHED' : 'practice.sttError');
    } finally {
      setPhase('idle');
    }
  }

  async function cancel() {
    const rec = recorderRef.current;
    recorderRef.current = null;
    if (rec) await rec.cancel().catch(() => {});
    setPhase('idle');
  }

  const label =
    phase === 'recording'
      ? t('practice.releaseToSend')
      : phase === 'busy'
        ? t('practice.transcribing')
        : t('practice.holdToTalk');

  return (
    <View style={styles.wrap}>
      <Pressable
        disabled={disabled || phase === 'busy'}
        onPressIn={() => void start()}
        onPressOut={() => void stop()}
        style={[
          styles.mic,
          phase === 'recording' && styles.micActive,
          (disabled || phase === 'busy') && styles.micDisabled,
        ]}
      >
        {phase === 'busy' ? (
          <ActivityIndicator color={tokens.paper} />
        ) : (
          <Text style={styles.micLabel}>{label}</Text>
        )}
      </Pressable>
      {phase === 'recording' ? (
        <Text style={styles.hint}>{t('practice.recording')}</Text>
      ) : null}
      <Pressable
        onPress={() => {
          void cancel();
          onPreferType();
        }}
        disabled={disabled || phase === 'busy'}
        style={styles.typeLink}
      >
        <Text style={styles.typeLinkText}>
          {preferTypeLabel ?? t('practice.typeInstead')}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8, alignItems: 'center' },
  mic: {
    minWidth: '100%',
    backgroundColor: tokens.primary,
    borderRadius: 16,
    paddingVertical: 18,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  micActive: { backgroundColor: tokens.primaryStrong },
  micDisabled: { opacity: 0.5 },
  micLabel: {
    color: tokens.paper,
    fontSize: 17,
    fontWeight: '700',
  },
  hint: { fontSize: 13, color: tokens.inkMuted },
  typeLink: { paddingVertical: 6 },
  typeLinkText: { fontSize: 14, color: tokens.primary, fontWeight: '600' },
});
