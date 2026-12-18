import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

/**
 * Public forced-update gate (B2 / §2.8).
 * Below min versions the app shows a blocking store screen.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const platform = (url.searchParams.get('platform') ?? '').toLowerCase();
  const appVersion =
    req.headers.get('x-app-version') ?? url.searchParams.get('version') ?? '';
  const uiLocale =
    req.headers.get('x-ui-locale') ?? url.searchParams.get('ui_locale') ?? '';

  if (appVersion || uiLocale || platform) {
    console.info('[min-app-version]', {
      platform: platform || null,
      appVersion: appVersion || null,
      uiLocale: uiLocale || null,
    });
  }

  const minIos = process.env.MIN_APP_VERSION_IOS ?? '0.1.0';
  const minAndroid = process.env.MIN_APP_VERSION_ANDROID ?? '0.1.0';

  return NextResponse.json({
    ios: minIos,
    android: minAndroid,
    /** Store URLs — replace once listings exist. */
    store: {
      ios: process.env.APP_STORE_URL ?? 'https://apps.apple.com',
      android:
        process.env.PLAY_STORE_URL ??
        'https://play.google.com/store/apps/details?id=com.aztalkie.app',
    },
  });
}
