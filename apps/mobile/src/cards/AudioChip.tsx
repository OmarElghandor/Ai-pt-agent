import { Pressable, Text, View } from 'react-native';
import { tokens } from '@a-z-talkie/shared';
import { Icon } from '../ui/Icon';
import { uiFont } from '../ui/type';
import { playCardTts } from './tts';
import { useTranslation } from 'react-i18next';

export function AudioChip({
  text,
  cacheKey,
  targetLang,
  showSlow,
  size = 'chip',
}: {
  text: string;
  cacheKey?: string;
  targetLang?: string;
  showSlow?: boolean;
  size?: 'default' | 'chip';
}) {
  const { t } = useTranslation();
  const icon = size === 'chip' ? 20 : 24;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Pressable
        onPress={() =>
          void playCardTts({ text, cacheKey, targetLang, rate: 1 })
        }
        accessibilityLabel={t('cards.listen')}
        style={{
          minHeight: 44,
          minWidth: 44,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="volume_up" size={icon} color={tokens.primary} />
        {showSlow ? (
          <Text style={[{ fontSize: 10, color: tokens.inkMuted }, uiFont()]}>
            {t('cards.listen')}
          </Text>
        ) : null}
      </Pressable>
      {showSlow ? (
        <Pressable
          onPress={() =>
            void playCardTts({ text, cacheKey, targetLang, rate: 0.7 })
          }
          accessibilityLabel={t('cards.listenSlow')}
          style={{
            minHeight: 44,
            minWidth: 44,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="slow_motion_video" size={icon} color={tokens.primary} />
          <Text style={[{ fontSize: 10, color: tokens.inkMuted }, uiFont()]}>
            {t('cards.listenSlow')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
