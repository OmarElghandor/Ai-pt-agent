import type { UiLocale } from '../api/common';

import arAuth from '../../i18n/ar-EG/auth.json';
import arOnboarding from '../../i18n/ar-EG/onboarding.json';
import arHome from '../../i18n/ar-EG/home.json';
import arSettings from '../../i18n/ar-EG/settings.json';
import arErrors from '../../i18n/ar-EG/errors.json';
import arCommon from '../../i18n/ar-EG/common.json';
import arLesson from '../../i18n/ar-EG/lesson.json';
import arCards from '../../i18n/ar-EG/cards.json';
import arPractice from '../../i18n/ar-EG/practice.json';
import arTalk from '../../i18n/ar-EG/talk.json';
import arLibrary from '../../i18n/ar-EG/library.json';
import arMicro from '../../i18n/ar-EG/micro.json';
import arPaywall from '../../i18n/ar-EG/paywall.json';
import arUsage from '../../i18n/ar-EG/usage.json';

import enAuth from '../../i18n/en/auth.json';
import enOnboarding from '../../i18n/en/onboarding.json';
import enHome from '../../i18n/en/home.json';
import enSettings from '../../i18n/en/settings.json';
import enErrors from '../../i18n/en/errors.json';
import enCommon from '../../i18n/en/common.json';
import enLesson from '../../i18n/en/lesson.json';
import enCards from '../../i18n/en/cards.json';
import enPractice from '../../i18n/en/practice.json';
import enTalk from '../../i18n/en/talk.json';
import enLibrary from '../../i18n/en/library.json';
import enMicro from '../../i18n/en/micro.json';
import enPaywall from '../../i18n/en/paywall.json';
import enUsage from '../../i18n/en/usage.json';

export type TranslationBundle = {
  common: typeof arCommon;
  auth: typeof arAuth;
  onboarding: typeof arOnboarding;
  home: typeof arHome;
  settings: typeof arSettings;
  errors: typeof arErrors;
  lesson: typeof arLesson;
  cards: typeof arCards;
  practice: typeof arPractice;
  talk: typeof arTalk;
  library: typeof arLibrary;
  micro: typeof arMicro;
  paywall: typeof arPaywall;
  usage: typeof arUsage;
};

export const TRANSLATIONS: Record<UiLocale, TranslationBundle> = {
  'ar-EG': {
    common: arCommon,
    auth: arAuth,
    onboarding: arOnboarding,
    home: arHome,
    settings: arSettings,
    errors: arErrors,
    lesson: arLesson,
    cards: arCards,
    practice: arPractice,
    talk: arTalk,
    library: arLibrary,
    micro: arMicro,
    paywall: arPaywall,
    usage: arUsage,
  },
  en: {
    common: enCommon,
    auth: enAuth,
    onboarding: enOnboarding,
    home: enHome,
    settings: enSettings,
    errors: enErrors,
    lesson: enLesson,
    cards: enCards,
    practice: enPractice,
    talk: enTalk,
    library: enLibrary,
    micro: enMicro,
    paywall: enPaywall,
    usage: enUsage,
  },
};

/** Flat resources for i18next `resources[locale].translation`. */
export function i18nResourcesFor(locale: UiLocale): Record<string, unknown> {
  const b = TRANSLATIONS[locale];
  return {
    ...prefixKeys('common', b.common),
    ...prefixKeys('auth', b.auth),
    ...prefixKeys('onboarding', b.onboarding),
    ...prefixKeys('home', b.home),
    ...prefixKeys('settings', b.settings),
    ...prefixKeys('errors', b.errors),
    ...prefixKeys('lesson', b.lesson),
    ...prefixKeys('cards', b.cards),
    ...prefixKeys('practice', b.practice),
    ...prefixKeys('talk', b.talk),
    ...prefixKeys('library', b.library),
    ...prefixKeys('micro', b.micro),
    ...prefixKeys('paywall', b.paywall),
    ...prefixKeys('usage', flattenUsage(b.usage)),
  };
}

function flattenUsage(usage: {
  kind: Record<string, string>;
  [key: string]: unknown;
}): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(usage)) {
    if (k === 'kind' && v && typeof v === 'object') {
      for (const [kind, label] of Object.entries(v as Record<string, string>)) {
        out[`kind.${kind}`] = label;
      }
      continue;
    }
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}

function prefixKeys(
  ns: string,
  obj: Record<string, unknown>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string') {
      out[`${ns}.${k}`] = v;
    } else if (v && typeof v === 'object') {
      Object.assign(out, prefixKeys(`${ns}.${k}`, v as Record<string, unknown>));
    }
  }
  return out;
}

/** Ensure every key in ar-EG exists in en (and vice versa). */
export function missingTranslationKeys(): string[] {
  const ar = i18nResourcesFor('ar-EG');
  const en = i18nResourcesFor('en');
  const missing: string[] = [];
  for (const k of Object.keys(ar)) {
    if (!(k in en)) missing.push(`en missing ${k}`);
  }
  for (const k of Object.keys(en)) {
    if (!(k in ar)) missing.push(`ar-EG missing ${k}`);
  }
  return missing;
}
