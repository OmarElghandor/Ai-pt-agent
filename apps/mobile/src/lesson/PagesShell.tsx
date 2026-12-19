import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { Icon } from '../ui/Icon';
import { uiFont } from '../ui/type';
import { LessonModeToggle } from './LessonModeToggle';

export function PagesShell({
  day,
  title,
  children,
  footer,
}: {
  day: number;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: tokens.paper, paddingTop: insets.top }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 12,
          height: 56,
          borderBottomWidth: 1,
          borderBottomColor: tokens.line,
        }}
      >
        <Pressable
          onPress={() =>
            router.replace({ pathname: '/day/[day]', params: { day: String(day) } })
          }
          accessibilityLabel={t('lesson.close')}
          style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="close" size={24} color={tokens.ink} />
        </Pressable>
        <Text
          numberOfLines={1}
          style={[{ flex: 1, fontSize: 14, color: tokens.ink }, uiFont('semibold')]}
        >
          {title}
        </Text>
        <LessonModeToggle day={day} mode="pages" />
      </View>
      <View style={{ flex: 1 }}>{children}</View>
      {footer}
    </View>
  );
}
