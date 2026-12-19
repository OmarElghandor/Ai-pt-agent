import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { MicRecorder } from '../audio/recorder';
import { Icon } from '../ui/Icon';
import { latinFont, uiFont } from '../ui/type';
import { stopTalkTts } from './tts';
import type { ChatUiMode } from './prefs';

type InputMode = 'voice' | 'text' | 'arabic';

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
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<InputMode>(
    layout === 'chat' ? 'text' : 'voice',
  );
  const [draft, setDraft] = useState('');
  const [phase, setPhase] = useState<'idle' | 'recording' | 'busy'>('idle');
  const recorderRef = useRef<MicRecorder | null>(null);
  const arabicRef = useRef(false);

  useEffect(() => {
    setMode(layout === 'chat' ? 'text' : 'voice');
  }, [layout]);

  useEffect(() => {
    if (!fillText?.trim()) return;
    setDraft(fillText);
    setMode('text');
    onFillConsumed?.();
  }, [fillText, onFillConsumed]);

  async function startMic(arabic: boolean) {
    if (disabled || busy || phase !== 'idle') return;
    stopTalkTts();
    arabicRef.current = arabic;
    const rec = new MicRecorder({
      language: arabic ? 'ar' : sttLanguage,
      expectLang: arabic ? 'ar' : expectLang,
    });
    recorderRef.current = rec;
    try {
      await rec.start();
      setPhase('recording');
    } catch {
      recorderRef.current = null;
    }
  }

  async function stopMic() {
    const rec = recorderRef.current;
    if (!rec || phase !== 'recording') return;
    setPhase('busy');
    recorderRef.current = null;
    try {
      const result = await rec.stopAndTranscribe();
      if (result.ok && result.text.trim()) {
        if (arabicRef.current && onArabicSend) onArabicSend(result.text.trim());
        else onSend(result.text.trim(), { via: 'voice' });
      }
    } finally {
      setPhase('idle');
      arabicRef.current = false;
    }
  }

  function sendDraft() {
    const text = draft.trim();
    if (!text || busy || disabled) return;
    setDraft('');
    if (mode === 'arabic' && onArabicSend) onArabicSend(text);
    else onSend(text, { via: 'text' });
  }

  const locked = Boolean(disabled || busy);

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
          }}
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

      {onHint ? (
        <Pressable
          disabled={locked || hintBusy}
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
          }}
        >
          <Icon name="lightbulb" size={18} color={tokens.primary} />
          <Text style={[{ fontSize: 13, color: tokens.ink }, uiFont()]}>
            {t('talk.helpReply')}
          </Text>
        </Pressable>
      ) : null}

      {mode === 'text' || mode === 'arabic' ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            editable={!locked}
            placeholder={
              mode === 'arabic' ? t('talk.askArabic') : t('talk.typePlaceholder')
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
            onPress={() => setMode('voice')}
            style={{
              width: 44,
              height: 44,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="mic" size={22} color={tokens.primary} />
          </Pressable>
        </View>
      ) : (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-end',
            justifyContent: 'center',
            gap: 18,
          }}
        >
          {onArabicSend ? null : <View style={{ width: 52, height: 52 }} />}
          {onArabicSend ? (
            <Pressable
              disabled={locked}
              onPress={() => setMode('text')}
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
          ) : null}
          <Pressable
            disabled={locked || phase === 'busy'}
            onPressIn={() => void startMic(false)}
            onPressOut={() => void stopMic()}
            accessibilityLabel={t('talk.speak')}
            style={{
              width: 76,
              height: 76,
              borderRadius: 38,
              backgroundColor:
                phase === 'recording' ? tokens.primaryStrong : tokens.primary,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: locked ? 0.5 : 1,
            }}
          >
            {phase === 'busy' ? (
              <ActivityIndicator color={tokens.paper} />
            ) : (
              <Icon name="mic" size={32} color={tokens.paper} fill />
            )}
          </Pressable>
          {onArabicSend ? (
            <Pressable
              disabled={locked}
              onPress={() => setMode('arabic')}
              onLongPress={() => void startMic(true)}
              onPressOut={() => {
                if (arabicRef.current) void stopMic();
              }}
              accessibilityLabel={t('talk.askArabic')}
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
                <Icon name="chat_bubble" size={22} color={tokens.ink} />
              </View>
              <Text
                style={[
                  {
                    fontSize: 10,
                    color: tokens.inkMuted,
                    textAlign: 'center',
                    maxWidth: 72,
                  },
                  uiFont(),
                ]}
              >
                {t('talk.askArabic')}
              </Text>
            </Pressable>
          ) : (
            <Pressable
              disabled={locked}
              onPress={() => setMode('text')}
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
      )}
    </View>
  );
}
