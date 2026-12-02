import type { LearnerGenderLabel } from '../genderAddress';
import type { AcceptedTl, AcceptedTlEntry } from './types';

export function normalizeAcceptedEntry(raw: AcceptedTl): AcceptedTlEntry {
  if (typeof raw === 'string') return { tl: raw };
  return {
    tl: raw.tl,
    ...(raw.extra ? { extra: true } : {}),
    ...(raw.gender === 'm' || raw.gender === 'f'
      ? { gender: raw.gender }
      : {}),
  };
}

export function normalizeAcceptedList(list: AcceptedTl[]): AcceptedTlEntry[] {
  return list.map(normalizeAcceptedEntry).filter((e) => e.tl.trim());
}

export function isExtraAccepted(entry: AcceptedTl): boolean {
  return typeof entry !== 'string' && entry.extra === true;
}

/**
 * Strings the learner may match / that we show for this gender.
 * Ungendered entries always included; opposite gender dropped.
 */
export function acceptedStringsForGender(
  list: AcceptedTl[],
  gender: LearnerGenderLabel | 'm' | 'f' | null | undefined,
): string[] {
  const g =
    gender === 'female' || gender === 'f'
      ? 'f'
      : gender === 'male' || gender === 'm'
        ? 'm'
        : null;
  const out: string[] = [];
  for (const entry of normalizeAcceptedList(list)) {
    if (entry.gender && g && entry.gender !== g) continue;
    // If gender unknown, keep both gendered forms so either works.
    out.push(entry.tl);
  }
  return out;
}

/** Prefer first gender-matching non-extra, else first matching. */
export function preferredAcceptedTl(
  list: AcceptedTl[],
  gender: LearnerGenderLabel | 'm' | 'f' | null | undefined,
): string | null {
  const g =
    gender === 'female' || gender === 'f'
      ? 'f'
      : gender === 'male' || gender === 'm'
        ? 'm'
        : null;
  let firstAny: string | null = null;
  for (const entry of normalizeAcceptedList(list)) {
    if (entry.gender && g && entry.gender !== g) continue;
    if (!firstAny) firstAny = entry.tl;
    if (!entry.extra) return entry.tl;
  }
  return firstAny;
}

export function formatAcceptedForReview(list: AcceptedTl[]): string {
  return normalizeAcceptedList(list)
    .map((e) => {
      const tags: string[] = [];
      if (e.extra) tags.push('extra');
      if (e.gender === 'm') tags.push('m');
      if (e.gender === 'f') tags.push('f');
      return tags.length ? `${e.tl} [${tags.join(',')}]` : e.tl;
    })
    .join(' · ');
}
