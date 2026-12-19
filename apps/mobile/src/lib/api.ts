import { Platform } from 'react-native';
import { API_BASE_URL, APP_VERSION } from './config';
import { getUiLocale } from './i18n';
import { authClient } from './auth-client';

export function appClientHeaders(): Record<string, string> {
  return {
    'x-app-version': APP_VERSION,
    'x-app-platform': Platform.OS === 'ios' ? 'ios' : 'android',
    'x-ui-locale': getUiLocale(),
    'x-timezone': Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

export async function apiFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  for (const [k, v] of Object.entries(appClientHeaders())) {
    headers.set(k, v);
  }
  // Expo client stores session cookies in SecureStore; better-auth fetch
  // plugin injects them when using authClient.$fetch. For plain fetch we
  // rely on the cookie jar the expo plugin maintains via getCookie if present.
  const getCookie = (
    authClient as unknown as { getCookie?: () => string | Promise<string> }
  ).getCookie;
  if (typeof getCookie === 'function') {
    const cookie = await getCookie();
    if (cookie) headers.set('cookie', cookie);
  }
  // Never force JSON on FormData — RN must set the multipart boundary.
  const isFormData =
    typeof FormData !== 'undefined' && init.body instanceof FormData;
  if (!headers.has('content-type') && init.body && !isFormData) {
    headers.set('content-type', 'application/json');
  }
  return fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
    credentials: 'omit',
  });
}
