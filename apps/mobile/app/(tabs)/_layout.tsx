import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';

export default function TabsLayout() {
  const { t } = useTranslation();
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: tokens.paper },
        headerTintColor: tokens.ink,
        tabBarActiveTintColor: tokens.primary,
        tabBarInactiveTintColor: tokens.inkMuted,
        tabBarStyle: {
          backgroundColor: tokens.paper,
          borderTopColor: tokens.line,
        },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('home.tabsHome') }} />
      <Tabs.Screen name="cards" options={{ title: t('home.tabsCards') }} />
      <Tabs.Screen name="talk" options={{ title: t('home.tabsTalk') }} />
      <Tabs.Screen name="library" options={{ title: t('home.tabsLibrary') }} />
      <Tabs.Screen name="me" options={{ title: t('home.tabsMe') }} />
    </Tabs>
  );
}
