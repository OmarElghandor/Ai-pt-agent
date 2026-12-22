import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import * as SecureStore from 'expo-secure-store';
import { getSetCookie } from '@better-auth/expo/client';
import {
  API_BASE_URL,
  OAUTH_BROWSER_BASE_URL,
  nativeAuthCallbackURL,
} from './config';
import { clientErrorMessage } from './errors';
import { i18n } from './i18n';
import { captureException } from './sentry';

const COOKIE_KEY = 'aztalkie_cookie';

/**
 * Android emulator Google OAuth uses the same API host as the rest of the
 * app (`localhost` + `adb reverse`) so the state cookie and Google callback
 * match the Console redirect URI.
 */
export async function signInWithGoogleAndroid(): Promise<
  | { ok: true }
  | { ok: false; cancelled: true }
  | { ok: false; cancelled?: false; error: string }
> {
  const callbackURL = await nativeAuthCallbackURL('/');
  const expoOrigin = Linking.createURL('');

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/api/auth/sign-in/social`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'expo-origin': expoOrigin,
        origin: expoOrigin,
        'x-skip-oauth-proxy': 'true',
      },
      body: JSON.stringify({
        provider: 'google',
        callbackURL,
        newUserCallbackURL: callbackURL,
        errorCallbackURL: await nativeAuthCallbackURL('/sign-in'),
      }),
    });
  } catch (e) {
    return {
      ok: false,
      error: clientErrorMessage(e),
    };
  }

  const setCookie = res.headers.get('set-cookie');
  if (setCookie) {
    const prev = (await SecureStore.getItemAsync(COOKIE_KEY)) ?? undefined;
    await SecureStore.setItemAsync(
      COOKIE_KEY,
      getSetCookie(setCookie, prev),
    );
  }

  const data = (await res.json()) as {
    url?: string;
    redirect?: boolean;
    message?: string;
    code?: string;
  };

  if (!res.ok || !data.url) {
    return {
      ok: false,
      error: clientErrorMessage(
        new Error(data.message || data.code || `google_signin_${res.status}`),
        {
          status: res.status,
          context: { screen: 'sign-in', provider: 'google' },
        },
      ),
    };
  }

  const params = new URLSearchParams({ authorizationURL: data.url });
  if (setCookie) {
    const oauthState = extractOAuthState(setCookie);
    if (oauthState) params.set('oauthState', oauthState);
  }

  const proxyURL = `${OAUTH_BROWSER_BASE_URL}/api/auth/expo-authorization-proxy?${params}`;

  const result = await WebBrowser.openAuthSessionAsync(proxyURL, callbackURL, {
    ...(Platform.OS === 'android' ? { showInRecents: true } : {}),
  });

  if (result.type !== 'success') {
    return { ok: false, cancelled: true };
  }

  let cookieParam: string | null = null;
  try {
    cookieParam = new URL(result.url).searchParams.get('cookie');
  } catch {
    captureException(new Error('google_bad_redirect'), {
      screen: 'sign-in',
      provider: 'google',
    });
    return { ok: false, error: i18n.t('auth.signInFailed') };
  }
  if (!cookieParam) {
    captureException(new Error('google_missing_session_cookie'), {
      screen: 'sign-in',
      provider: 'google',
    });
    return { ok: false, error: i18n.t('auth.signInFailed') };
  }

  const prev = (await SecureStore.getItemAsync(COOKIE_KEY)) ?? undefined;
  await SecureStore.setItemAsync(
    COOKIE_KEY,
    getSetCookie(cookieParam, prev),
  );

  return { ok: true };
}

function extractOAuthState(setCookie: string): string | null {
  const match = setCookie.match(
    /(?:^|,)\s*(?:__Secure-)?better-auth\.oauth_state=([^;,\s]+)/i,
  );
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}
