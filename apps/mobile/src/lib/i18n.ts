import { DevSettings, I18nManager } from 'react-native';
import * as Updates from 'expo-updates';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as Localization from 'expo-localization';
import * as SecureStore from 'expo-secure-store';
import {
  defaultUiLocaleFromDevice,
  directionForUiLocale,
  i18nResourcesFor,
  type UiLocale,
} from '@a-z-talkie/shared';

const UI_LOCALE_KEY = 'aztalkie.ui_locale';
const RTL_RELOAD_KEY = 'aztalkie.rtl_reload';
const deviceTag = Localization.getLocales()[0]?.languageTag ?? 'en';
const initialLocale = defaultUiLocaleFromDevice(deviceTag);

void i18n.use(initReactI18next).init({
  compatibilityJSON: 'v4',
  lng: initialLocale,
  fallbackLng: 'en',
  resources: {
    'ar-EG': { translation: i18nResourcesFor('ar-EG') },
    en: { translation: i18nResourcesFor('en') },
  },
  interpolation: { escapeValue: false },
});

export function getUiLocale(): UiLocale {
  const lng = i18n.language;
  return lng === 'ar-EG' || lng === 'en' ? lng : 'en';
}

export function getLayoutDirection() {
  return directionForUiLocale(getUiLocale());
}

function isUiLocale(value: string | null | undefined): value is UiLocale {
  return value === 'ar-EG' || value === 'en';
}

function applyLayoutDirection(locale: UiLocale): boolean {
  const rtl = directionForUiLocale(locale) === 'rtl';
  if (I18nManager.isRTL === rtl) return false;
  void I18nManager.allowRTL(rtl);
  void I18nManager.forceRTL(rtl);
  return true;
}

function reloadForDirection(): void {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    DevSettings.reload();
    return;
  }
  void Updates.reloadAsync().catch(() => {
    DevSettings.reload();
  });
}

async function persistUiLocale(locale: UiLocale): Promise<void> {
  try {
    await SecureStore.setItemAsync(UI_LOCALE_KEY, locale);
  } catch {
    /* storage is best-effort */
  }
}

export async function hydrateUiLocale(): Promise<UiLocale> {
  let locale = initialLocale;
  try {
    const stored = await SecureStore.getItemAsync(UI_LOCALE_KEY);
    if (isUiLocale(stored)) locale = stored;
  } catch {
    /* keep device default */
  }
  if (i18n.language !== locale) {
    await i18n.changeLanguage(locale);
  }
  if (applyLayoutDirection(locale)) {
    let alreadyReloaded = false;
    try {
      alreadyReloaded = (await SecureStore.getItemAsync(RTL_RELOAD_KEY)) === '1';
    } catch {
      alreadyReloaded = false;
    }
    if (!alreadyReloaded) {
      try {
        await SecureStore.setItemAsync(RTL_RELOAD_KEY, '1');
      } catch {
        /* reload anyway */
      }
      reloadForDirection();
    }
  } else {
    try {
      await SecureStore.deleteItemAsync(RTL_RELOAD_KEY);
    } catch {
      /* ignore */
    }
  }
  return locale;
}

export async function setUiLocale(locale: UiLocale): Promise<void> {
  await persistUiLocale(locale);
  await i18n.changeLanguage(locale);
  if (applyLayoutDirection(locale)) {
    reloadForDirection();
  }
}

export async function applyAccountUiLocale(
  locale: string | null | undefined,
): Promise<void> {
  if (!isUiLocale(locale)) return;
  if (getUiLocale() === locale) {
    await persistUiLocale(locale);
    return;
  }
  await setUiLocale(locale);
}

export { i18n, initialLocale };
