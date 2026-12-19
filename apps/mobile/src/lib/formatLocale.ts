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

/** Two-digit station numbers, matching web day-map ٠١ / 01. */
export function formatPadCount(n: number): string {
  const s = String(Math.trunc(n)).padStart(2, '0');
  if (getUiLocale() !== 'ar-EG') return s;
  return s
    .split('')
    .map((c) => EASTERN[Number(c)] ?? c)
    .join('');
}
