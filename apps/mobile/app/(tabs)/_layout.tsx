import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Tabs, usePathname } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tokens } from '@a-z-talkie/shared';
import { apiFetch } from '../../src/lib/api';
import { Icon } from '../../src/ui/Icon';
import { uiFont } from '../../src/ui/type';

function TabIcon({
  name,
  focused,
  color,
  showDot,
}: {
  name: string;
  focused: boolean;
  color: string;
  showDot?: boolean;
}) {
  return (
    <View style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={name} size={24} fill={focused} color={color} />
      {showDot ? (
        <View
          style={{
            position: 'absolute',
            top: 2,
            end: 0,
            width: 6,
            height: 6,
            borderRadius: 3,
            backgroundColor: tokens.primary,
          }}
        />
      ) : null}
    </View>
  );
}

export default function TabsLayout() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const [reviewPending, setReviewPending] = useState(false);

  const peekReview = useCallback(async () => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const res = await apiFetch('/api/v2/review/today?peek=1', {
        headers: { 'x-timezone': tz },
      });
      if (!res.ok) {
        setReviewPending(false);
        return;
      }
      const json = (await res.json()) as { empty?: boolean; status?: string };
      setReviewPending(
        Boolean(!json.empty && json.status !== 'done' && json.status !== 'none'),
      );
    } catch {
      setReviewPending(false);
    }
  }, []);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      void peekReview();
    });
    return () => cancelAnimationFrame(id);
  }, [peekReview, pathname]);

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: tokens.paper },
        headerTintColor: tokens.ink,
        tabBarActiveTintColor: tokens.primary,
        tabBarInactiveTintColor: tokens.chromeMuted,
        tabBarLabelStyle: {
          ...uiFont('semibold'),
          fontSize: 12,
        },
        tabBarStyle: {
          backgroundColor: tokens.tabBar,
          borderTopColor: tokens.tabBorder,
          paddingBottom: Math.max(insets.bottom, 12),
          paddingTop: 8,
          height: 64 + Math.max(insets.bottom, 12),
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('home.tabsHome'),
          headerShown: false,
          tabBarIcon: ({ focused, color }) => (
            <TabIcon
              name="signpost"
              focused={focused}
              color={String(color)}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="review"
        options={{
          title: t('home.tabsReview'),
          headerShown: false,
          tabBarStyle: { display: 'none' },
          tabBarIcon: ({ focused, color }) => (
            <TabIcon
              name="autorenew"
              focused={focused}
              color={String(color)}
              showDot={reviewPending && !focused}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="cards"
        options={{
          title: t('home.tabsCards'),
          headerShown: false,
          tabBarIcon: ({ focused, color }) => (
            <TabIcon name="layers" focused={focused} color={String(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="talk"
        options={{
          title: t('home.tabsTalk'),
          headerShown: false,
          tabBarIcon: ({ focused, color }) => (
            <TabIcon name="chat" focused={focused} color={String(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="library"
        options={{
          title: t('home.tabsLibrary'),
          href: null,
        }}
      />
      <Tabs.Screen
        name="me"
        options={{
          title: t('home.tabsMe'),
          href: null,
        }}
      />
    </Tabs>
  );
}
