import { I18nManager, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { Icon } from '../ui/Icon';
import { latinFont, uiFont } from '../ui/type';
import { formatCount } from '../lib/formatLocale';

export function LessonChatHeader({
  day,
  stepIndex,
  stepCount,
  muted,
  onBack,
  onMap,
  onTogglePages,
  onToggleMute,
}: {
  day: number;
  stepIndex: number;
  stepCount: number;
  muted: boolean;
  onBack: () => void;
  onMap: () => void;
  onTogglePages: () => void;
  onToggleMute: () => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const current = Math.min(stepIndex + 1, Math.max(stepCount, 1));
  const total = Math.max(stepCount, 1);
  const progressPct = Math.round((current / total) * 100);

  return (
    <View style={{ backgroundColor: tokens.paper, paddingTop: insets.top }}>
      <View
        style={{
          height: 52,
          paddingHorizontal: 16,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Pressable
          onPress={onBack}
          accessibilityLabel={t('lesson.back')}
          style={iconBtn}
        >
          <Icon name="arrow_forward" size={20} color={tokens.inkMuted} />
        </Pressable>

        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={[{ fontSize: 16, color: tokens.ink }, uiFont('bold')]}>
            {t('lesson.dayTitle', { day: formatCount(day) })}
          </Text>
          <Text style={{ marginHorizontal: 4, color: tokens.inkMuted }}>·</Text>
          <Text style={[{ fontSize: 16, color: tokens.inkMuted }, latinFont]}>
            {t('lesson.diaTitle', { day })}
          </Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Pressable
            onPress={onMap}
            accessibilityLabel={t('lesson.dayMap')}
            style={iconBtn}
          >
            <Icon name="map" size={20} color={tokens.inkMuted} />
          </Pressable>
          <Pressable
            onPress={onTogglePages}
            accessibilityLabel={t('lesson.slides')}
            style={iconBtn}
          >
            <Icon name="view_carousel" size={20} color={tokens.inkMuted} />
          </Pressable>
          <Pressable
            onPress={onToggleMute}
            accessibilityLabel={muted ? t('lesson.muteOn') : t('lesson.muteOff')}
            style={iconBtn}
          >
            <Icon
              name={muted ? 'volume_off' : 'volume_up'}
              size={20}
              color={tokens.primary}
            />
          </Pressable>
        </View>
      </View>
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={t('lesson.progressA11y', {
          current: formatCount(current),
          total: formatCount(total),
        })}
        style={{ height: 2, backgroundColor: tokens.panel, overflow: 'hidden' }}
      >
        <View
          style={{
            alignSelf: I18nManager.isRTL ? 'flex-start' : 'flex-end',
            height: 2,
            width: `${progressPct}%`,
            backgroundColor: tokens.primary,
          }}
        />
      </View>
    </View>
  );
}

const iconBtn = {
  width: 36,
  height: 36,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  borderRadius: 18,
};
