import { Platform } from 'react-native';
import Constants from 'expo-constants';

/**
 * Host machine LAN IP from Expo (e.g. "192.168.1.125:8081").
 */
function expoHostIp(): string | null {
  const hostUri =
    Constants.expoConfig?.hostUri ??
    Constants.expoGoConfig?.debuggerHost ??
    (
      Constants as {
        manifest?: { debuggerHost?: string };
      }
    ).manifest?.debuggerHost;
  if (!hostUri) return null;
  const host = hostUri.split(':')[0]?.trim();
  if (!host || host === 'localhost' || host === '127.0.0.1') return null;
  return host;
}

/**
 * API base URL used by fetch / Better Auth client.
 *
 * Android emulator: never use localhost — that is the device itself.
 * `10.0.2.2` is the emulator’s alias for the host loopback (no adb reverse).
 */
function resolveApiBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');
  if (fromEnv) return fromEnv;
  if (!__DEV__) return 'https://aztalkie.com';

  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:3000';
  }

  const lan = expoHostIp();
  if (lan) return `http://${lan}:3000`;
  return 'http://127.0.0.1:3000';
}

export const API_BASE_URL = resolveApiBaseUrl();

/**
 * Host used only inside Chrome Custom Tabs for the Better Auth Expo OAuth
 * proxy + Google redirect. Must match BETTER_AUTH_URL / Google Console
 * (`http://localhost:3000/...`). Requires:
 *   adb reverse tcp:3000 tcp:3000
 */
export const OAUTH_BROWSER_BASE_URL =
  Platform.OS === 'android' && __DEV__
    ? 'http://localhost:3000'
    : API_BASE_URL;

export const GOOGLE_WEB_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || '';

export const APP_VERSION =
  Constants.expoConfig?.version ?? Constants.nativeAppVersion ?? '0.1.0';

export const APP_SCHEME = 'aztalkie';
