import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { Icon } from '../ui/Icon';
import { uiFont } from '../ui/type';
import type { ChatUiMode } from './prefs';

export function ChatModePill({
  mode,
  onChange,
}: {
  mode: ChatUiMode;
  onChange: (mode: ChatUiMode) => void;
}) {
  const { t } = useTranslation();
  return (
    <View
      style={{
        alignSelf: 'center',
        flexDirection: 'row',
        backgroundColor: tokens.panel,
        borderRadius: 999,
        padding: 4,
        gap: 4,
      }}
    >
      {(
        [
          ['voice', 'mic', t('talk.voice')],
          ['chat', 'chat_bubble', t('talk.chat')],
        ] as const
      ).map(([id, icon, label]) => {
        const on = mode === id;
        return (
          <Pressable
            key={id}
            onPress={() => onChange(id)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              borderRadius: 999,
              paddingHorizontal: 12,
              paddingVertical: 6,
              backgroundColor: on ? tokens.primary : 'transparent',
            }}
          >
            <Icon
              name={icon}
              size={16}
              color={on ? tokens.paper : tokens.inkMuted}
            />
            <Text
              style={[
                { fontSize: 13, color: on ? tokens.paper : tokens.inkMuted },
                uiFont('semibold'),
              ]}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
