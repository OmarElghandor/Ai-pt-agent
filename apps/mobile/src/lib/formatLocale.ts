import { getUiLocale } from './i18n';

const EASTERN = '٠١٢٣٤٥٦٧٨٩';

/** Format integers with Eastern Arabic digits when UI is ar-EG. */
export function formatCount(n: number): string {
  const s = String(Math.trunc(n));
  if (getUiLocale() !== 'ar-EG') return s;
  return s
    .split('')
    .map((c) => EASTERN[Number(c)] ?? c)
    .join('');
}
