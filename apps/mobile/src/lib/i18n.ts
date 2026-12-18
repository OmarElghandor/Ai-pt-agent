import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as Localization from 'expo-localization';
import {
  defaultUiLocaleFromDevice,
  directionForUiLocale,
  i18nResourcesFor,
  type UiLocale,
} from '@a-z-talkie/shared';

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

export async function setUiLocale(locale: UiLocale): Promise<void> {
  await i18n.changeLanguage(locale);
}

export { i18n, initialLocale };
