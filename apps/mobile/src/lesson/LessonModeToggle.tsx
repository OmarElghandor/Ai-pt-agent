import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { uiFont } from '../ui/type';
import { writePlayMode } from './prefs';

export function LessonModeToggle({
  day,
  mode,
}: {
  day: number;
  mode: 'chat' | 'pages';
}) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <View
      style={{
        flexDirection: 'row',
        borderRadius: 999,
        borderWidth: 1,
        borderColor: tokens.line,
        backgroundColor: tokens.card,
        padding: 2,
      }}
    >
      <Pressable
        onPress={() => {
          void writePlayMode('chat');
          router.push({ pathname: '/day/[day]/chat', params: { day: String(day) } });
        }}
        style={{
          borderRadius: 999,
          paddingHorizontal: 10,
          paddingVertical: 4,
          backgroundColor: mode === 'chat' ? tokens.primary : 'transparent',
        }}
      >
        <Text
          style={[
            { fontSize: 11, color: mode === 'chat' ? tokens.paper : tokens.inkMuted },
            uiFont(mode === 'chat' ? 'semibold' : 'regular'),
          ]}
        >
          {t('lesson.chat')}
        </Text>
      </Pressable>
      <Pressable
        onPress={() => void writePlayMode('pages')}
        style={{
          borderRadius: 999,
          paddingHorizontal: 10,
          paddingVertical: 4,
          backgroundColor: mode === 'pages' ? tokens.primary : 'transparent',
        }}
      >
        <Text
          style={[
            { fontSize: 11, color: mode === 'pages' ? tokens.paper : tokens.inkMuted },
            uiFont(mode === 'pages' ? 'semibold' : 'regular'),
          ]}
        >
          {t('lesson.pages')}
        </Text>
      </Pressable>
    </View>
  );
}
