import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { APP_VERSION } from './config';
import { getUiLocale } from './i18n';

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim() || '';

let initialized = false;

/**
 * Crash + error reporting (§2.1 / MB8).
 * No-ops when EXPO_PUBLIC_SENTRY_DSN is unset (local / CI without secrets).
 */
export function initSentry(): void {
  if (initialized) return;
  if (!dsn) {
    initialized = true;
    return;
  }
  Sentry.init({
    dsn,
    tracesSampleRate: 0.15,
    environment:
      process.env.EXPO_PUBLIC_SENTRY_ENV?.trim() ||
      (typeof __DEV__ !== 'undefined' && __DEV__ ? 'development' : 'production'),
    release: `a-z-talkie-mobile@${APP_VERSION}`,
    dist: Constants.expoConfig?.ios?.buildNumber
      ? String(Constants.expoConfig.ios.buildNumber)
      : Constants.expoConfig?.android?.versionCode
        ? String(Constants.expoConfig.android.versionCode)
        : undefined,
  });
  Sentry.setTag('app_version', APP_VERSION);
  Sentry.setTag('platform', Platform.OS);
  Sentry.setTag('ui_locale', getUiLocale());
  initialized = true;
}

export function setSentryUser(opts: {
  id: string;
  course?: string | null;
  pair?: string | null;
}): void {
  if (!dsn) return;
  Sentry.setUser({ id: opts.id });
  if (opts.course) Sentry.setTag('course', opts.course);
  if (opts.pair) Sentry.setTag('pair', opts.pair);
  Sentry.setTag('ui_locale', getUiLocale());
}

export function clearSentryUser(): void {
  if (!dsn) return;
  Sentry.setUser(null);
}

export function captureException(
  err: unknown,
  context?: Record<string, unknown>,
): void {
  if (!dsn) return;
  Sentry.captureException(err, context ? { extra: context } : undefined);
}

export { Sentry };
