import { useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { I18nextProvider } from 'react-i18next';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { tokens } from '@a-z-talkie/shared';
import {
  applyAccountUiLocale,
  hydrateUiLocale,
  i18n,
} from '../src/lib/i18n';
import { apiFetch } from '../src/lib/api';
import { useSession } from '../src/lib/auth-client';
import {
  clearSentryUser,
  initSentry,
  setSentryUser,
  Sentry,
} from '../src/lib/sentry';
import { fontAssets } from '../src/ui/fonts';
import { ScreenLoading } from '../src/ui/ScreenLoading';

initSentry();
void SplashScreen.preventAutoHideAsync();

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

function AccountLocaleBridge() {
  const { data: session } = useSession();
  const userId = (session?.user as { id?: string } | undefined)?.id;
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await apiFetch('/api/v2/me');
        if (!res.ok || cancelled) return;
        const json = (await res.json()) as {
          user?: { ui_locale?: string | null };
        };
        if (!cancelled) await applyAccountUiLocale(json.user?.ui_locale);
      } catch {
        /* keep the current UI locale */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);
  return null;
}

function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  const [localeReady, setLocaleReady] = useState(false);

  useEffect(() => {
    void hydrateUiLocale().finally(() => setLocaleReady(true));
  }, []);

  useEffect(() => {
    if ((fontsLoaded || fontError) && localeReady) {
      void SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError, localeReady]);

  if ((!fontsLoaded && !fontError) || !localeReady) {
    return <ScreenLoading />;
  }

  return (
    <I18nextProvider i18n={i18n}>
      <SentryUserBridge />
      <AccountLocaleBridge />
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
        <Stack.Screen
          name="consent"
          options={{ title: i18n.t('onboarding.consentTitle'), headerShown: false }}
        />
        <Stack.Screen name="settings" options={{ title: i18n.t('settings.title') }} />
        <Stack.Screen name="paywall" options={{ title: i18n.t('paywall.title') }} />
        <Stack.Screen
          name="day/[day]/index"
          options={{ title: 'Day', headerShown: false }}
        />
        <Stack.Screen
          name="day/[day]/chat"
          options={{ title: 'Lesson', headerShown: false }}
        />
        <Stack.Screen
          name="day/[day]/page/[pageId]"
          options={{ title: 'Lesson', headerShown: false }}
        />
        <Stack.Screen
          name="day/[day]/find-image"
          options={{ title: 'Lesson', headerShown: false }}
        />
        <Stack.Screen
          name="day/[day]/questions"
          options={{ title: 'Lesson', headerShown: false }}
        />
        <Stack.Screen
          name="cards/deck/[id]"
          options={{ title: 'Deck', headerShown: false }}
        />
        <Stack.Screen
          name="cards/review"
          options={{ title: 'Review', headerShown: false }}
        />
        <Stack.Screen
          name="cards/create"
          options={{ title: 'Create', headerShown: false }}
        />
        <Stack.Screen
          name="practice"
          options={{ title: 'Practice', headerShown: false }}
        />
        <Stack.Screen
          name="talk/practice"
          options={{ title: 'Practice', headerShown: false }}
        />
        <Stack.Screen
          name="talk/chat"
          options={{ title: 'Free chat', headerShown: false }}
        />
        <Stack.Screen
          name="talk/session"
          options={{ title: 'Session', headerShown: false }}
        />
        <Stack.Screen
          name="talk/custom/index"
          options={{ title: 'Custom', headerShown: false }}
        />
        <Stack.Screen
          name="talk/custom/chat"
          options={{ title: 'Custom', headerShown: false }}
        />
        <Stack.Screen
          name="talk/custom/[id]"
          options={{ title: 'Custom', headerShown: false }}
        />
        <Stack.Screen
          name="roleplay/index"
          options={{ title: 'Role-play', headerShown: false }}
        />
        <Stack.Screen
          name="roleplay/[id]"
          options={{ title: 'Role-play', headerShown: false }}
        />
        <Stack.Screen name="library/[slug]" options={{ headerShown: false }} />
        <Stack.Screen name="micro/index" options={{ title: i18n.t('micro.title') }} />
        <Stack.Screen
          name="micro/[series]/index"
          options={{ title: 'Clip', headerShown: false }}
        />
        <Stack.Screen
          name="micro/[series]/[clip]"
          options={{ title: 'Clip', headerShown: false }}
        />
        <Stack.Screen
          name="week-review"
          options={{ title: 'Week review', headerShown: false }}
        />
      </Stack>
    </I18nextProvider>
  );
}

export default Sentry.wrap(RootLayout);
