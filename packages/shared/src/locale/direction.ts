import type { UiLocale } from '../api/common';

export type LayoutDirection = 'rtl' | 'ltr';

/** UI language → layout direction (00 §0 / 20 §2.10). */
export function directionForUiLocale(locale: string): LayoutDirection {
  const n = locale.trim().toLowerCase();
  if (n === 'ar' || n.startsWith('ar-') || n === 'arz') return 'rtl';
  return 'ltr';
}

export function isRtlUiLocale(locale: string): boolean {
  return directionForUiLocale(locale) === 'rtl';
}

/** Default UI locale from a BCP-47 / device language tag. */
export function defaultUiLocaleFromDevice(
  deviceLang: string | null | undefined,
): UiLocale {
  const n = (deviceLang ?? '').trim().toLowerCase();
  if (n.startsWith('ar')) return 'ar-EG';
  return 'en';
}
