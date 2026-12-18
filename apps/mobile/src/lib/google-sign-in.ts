import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import * as SecureStore from 'expo-secure-store';
import { getSetCookie } from '@better-auth/expo/client';
import { API_BASE_URL, OAUTH_BROWSER_BASE_URL } from './config';

const COOKIE_KEY = 'aztalkie_cookie';

/**
 * Android emulator Google OAuth:
 * - App fetch uses 10.0.2.2 (reaches the Mac without adb reverse).
 * - Chrome Custom Tab uses 127.0.0.1 via `adb reverse` so Google’s
 *   redirect_uri stays http://127.0.0.1:3000/... / localhost (allowed).
 */
export async function signInWithGoogleAndroid(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  const callbackURL = Linking.createURL('/');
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
        errorCallbackURL: Linking.createURL('/sign-in'),
      }),
    });
  } catch (e) {
    return {
      ok: false,
      error: `Can’t reach ${API_BASE_URL}. Is next dev on :3000?`,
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
      error: data.message || data.code || `Sign-in failed (${res.status})`,
    };
  }

  const params = new URLSearchParams({ authorizationURL: data.url });
  if (setCookie) {
    const oauthState = extractOAuthState(setCookie);
    if (oauthState) params.set('oauthState', oauthState);
  }

  // Browser must hit 127.0.0.1 so Google redirects back to a registered URI.
  const proxyURL = `${OAUTH_BROWSER_BASE_URL}/api/auth/expo-authorization-proxy?${params}`;

  const result = await WebBrowser.openAuthSessionAsync(proxyURL, callbackURL, {
    ...(Platform.OS === 'android' ? { showInRecents: true } : {}),
  });

  if (result.type !== 'success') {
    return { ok: false, error: 'Sign-in cancelled' };
  }

  let cookieParam: string | null = null;
  try {
    cookieParam = new URL(result.url).searchParams.get('cookie');
  } catch {
    return { ok: false, error: 'Bad redirect from auth' };
  }
  if (!cookieParam) {
    return {
      ok: false,
      error:
        'No session cookie returned. Run: adb reverse tcp:3000 tcp:3000',
    };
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
