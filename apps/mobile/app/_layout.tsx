import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { I18nManager } from 'react-native';
import { I18nextProvider } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { i18n, getLayoutDirection } from '../src/lib/i18n';
import { useSession } from '../src/lib/auth-client';
import {
  clearSentryUser,
  initSentry,
  setSentryUser,
  Sentry,
} from '../src/lib/sentry';

initSentry();

const dir = getLayoutDirection();
if (I18nManager.isRTL !== (dir === 'rtl')) {
  // Direction flips require a reload on native; set once at cold start.
  void I18nManager.allowRTL(dir === 'rtl');
  void I18nManager.forceRTL(dir === 'rtl');
}

function SentryUserBridge() {
  const { data: session } = useSession();
  useEffect(() => {
    const user = session?.user as
      | {
          id?: string;
          active_course?: string | null;
        }
      | undefined;
    if (user?.id) {
      const course = user.active_course ?? null;
      setSentryUser({
        id: user.id,
        course,
        pair: course ? course.split('-').slice(0, 2).join('-') : null,
      });
    } else {
      clearSentryUser();
    }
  }, [session]);
  return null;
}

function RootLayout() {
  return (
    <I18nextProvider i18n={i18n}>
      <SentryUserBridge />
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: tokens.paper },
          headerTintColor: tokens.ink,
          contentStyle: { backgroundColor: tokens.paper },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="sign-in" options={{ title: 'A-Z Talkie' }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="force-update" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        <Stack.Screen name="paywall" options={{ title: 'Subscribe' }} />
        <Stack.Screen
          name="day/[day]/chat"
          options={{ title: 'Lesson', headerShown: false }}
        />
        <Stack.Screen name="cards/deck/[id]" options={{ title: 'Deck' }} />
        <Stack.Screen name="cards/review" options={{ title: 'Review' }} />
        <Stack.Screen name="practice" options={{ title: 'Practice' }} />
        <Stack.Screen name="talk/chat" options={{ title: 'Free chat' }} />
        <Stack.Screen name="talk/custom/index" options={{ title: 'Custom' }} />
        <Stack.Screen name="talk/custom/[id]" options={{ title: 'Custom' }} />
        <Stack.Screen name="roleplay/index" options={{ title: 'Role-play' }} />
        <Stack.Screen
          name="roleplay/[id]"
          options={{ title: 'Role-play', headerShown: false }}
        />
        <Stack.Screen name="library/[slug]" options={{ title: 'Episode' }} />
        <Stack.Screen
          name="micro/[series]/index"
          options={{ title: 'Series' }}
        />
        <Stack.Screen
          name="micro/[series]/[clip]"
          options={{ title: 'Clip' }}
        />
        <Stack.Screen name="review" options={{ title: 'Week review' }} />
      </Stack>
    </I18nextProvider>
  );
}

export default Sentry.wrap(RootLayout);
