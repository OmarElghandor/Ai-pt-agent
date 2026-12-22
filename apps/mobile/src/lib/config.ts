import { NativeModules, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';

/**
 * Metro host from Expo, including port (e.g. "192.168.1.125:8081").
 */
function expoHostUri(): string | null {
  const hostUri =
    Constants.expoConfig?.hostUri ??
    Constants.expoGoConfig?.debuggerHost ??
    (
      Constants as {
        manifest?: { debuggerHost?: string };
      }
    ).manifest?.debuggerHost;
  const trimmed = hostUri?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Host machine LAN IP from Expo (e.g. "192.168.1.125").
 */
function expoHostIp(): string | null {
  const hostUri = expoHostUri();
  if (!hostUri) return null;
  const host = hostUri.split(':')[0]?.trim();
  if (!host || host === 'localhost' || host === '127.0.0.1') return null;
  return host;
}

function isExpoGo(): boolean {
  return (
    Boolean(Constants.expoVersion) ||
    Constants.appOwnership === 'expo' ||
    Constants.executionEnvironment === 'storeClient'
  );
}

function hostFromExpUrl(url: string | null | undefined): string | null {
  if (!url?.startsWith('exp://') && !url?.startsWith('exp:')) return null;
  try {
    const parsed = new URL(url);
    return parsed.host || null;
  } catch {
    const rest = url.replace(/^exp:\/*/i, '');
    const host = rest.split('/')[0]?.trim();
    return host || null;
  }
}

function metroHostFromScriptUrl(): string | null {
  const scriptURL = NativeModules.SourceCode?.scriptURL as string | undefined;
  if (!scriptURL) return null;
  try {
    const parsed = new URL(scriptURL);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.host || null;
    }
  } catch {
    // ignore malformed script URLs
  }
  return null;
}

function expoGoMetroHost(): string | null {
  return (
    expoHostUri() ||
    hostFromExpUrl(Constants.experienceUrl) ||
    hostFromExpUrl(Constants.linkingUri) ||
    metroHostFromScriptUrl()
  );
}

/**
 * API base URL used by fetch / Better Auth client.
 *
 * Android emulator: localhost is the device itself unless
 * `adb reverse tcp:3000 tcp:3000` is set. Google OAuth must stay on the
 * same host as the Console redirect URI (`localhost`) so the state cookie
 * is present on the callback. `10.0.2.2` is rejected by Google as a private IP.
 */
function resolveApiBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');
  if (fromEnv) return fromEnv;
  if (!__DEV__) return 'https://www.aztalkie.com';

  if (Platform.OS === 'android') {
    return 'http://localhost:3000';
  }

  const lan = expoHostIp();
  if (lan) return `http://${lan}:3000`;
  return 'http://localhost:3000';
}

export const API_BASE_URL = resolveApiBaseUrl();

/** Browser OAuth must use the same host as the API (state cookie + redirect URI). */
export const OAUTH_BROWSER_BASE_URL = API_BASE_URL;

export const GOOGLE_WEB_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || '';

export const APP_VERSION =
  Constants.expoConfig?.version ?? Constants.nativeAppVersion ?? '0.1.0';

export const APP_SCHEME = 'aztalkie';

/**
 * OAuth must return to a scheme the running client can open.
 * Expo Go handles `exp://…`; `aztalkie://` is only registered in native builds.
 * This emulator’s Expo Go reports `executionEnvironment: bare`, so the
 * `aztalkie://` handler check is the reliable signal.
 */
export async function nativeAuthCallbackURL(path: string): Promise<string> {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const created = Linking.createURL(normalized);
  const metroHost = expoGoMetroHost();
  if (!metroHost) return created;

  const expoGoClient =
    isExpoGo() || !(await Linking.canOpenURL(`${APP_SCHEME}://`));
  if (expoGoClient) {
    return `exp://${metroHost}/--${normalized}`;
  }
  return created;
}
