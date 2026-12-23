/**
 * When to skip the async free-text correction call (K2).
 */

import { isExplanationTurn } from '@/lib/v2/chat/teachRequest';

export function countContentTokens(text: string): number {
  return (text.trim().match(/[\p{L}\p{N}]+/gu) ?? []).length;
}

/** Arabic letter count ≥ Latin → skip grader (e.g. «ليه à مش a؟»). */
export function isMostlyArabic(text: string): boolean {
  const ar = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const lat = (text.match(/[A-Za-zÀ-ÿ]/g) ?? []).length;
  return ar > 0 && ar >= lat;
}

export function shouldFireFreeTextCorrection(opts: {
  learnerText: string;
  /** Chip / ساعدني أرد path. */
  assisted?: boolean;
  /** Survival button path. */
  survival?: boolean;
  /** Side-channel kind if any (Arabic/English). */
  sideChannel?: boolean;
  /** Exact chip / accepted form match (short answers). */
  exactAccepted?: boolean;
}): boolean {
  const t = opts.learnerText.trim();
  if (!t) return false;
  if (opts.assisted || opts.survival || opts.sideChannel) return false;
  if (opts.exactAccepted && countContentTokens(t) < 2) return false;
  // Need some Portuguese letters.
  if (!/[A-Za-zÀ-ÿ]/.test(t)) return false;
  // Mostly Arabic with a stray Latin letter (à / a) — not a PT line to grade.
  if (isMostlyArabic(t)) return false;
  // Explanation / quoted-PT questions — grade only the learner's own sentence.
  if (isExplanationTurn(t)) return false;
  return true;
}

/** Chip / frame exact match (accent-insensitive). */
export function matchesAcceptedForm(
  learnerText: string,
  accepted: string[],
): boolean {
  const norm = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  const n = norm(learnerText);
  if (!n) return false;
  return accepted.some((a) => norm(a) === n);
}
