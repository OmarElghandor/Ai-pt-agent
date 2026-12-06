import { stripAccents } from '../normalize';

/** Spoken compare: case, punct, hyphens, accents ignored; spaces collapsed. */
export function normalizeSpoken(raw: string): string {
  return stripAccents(
    raw
      .normalize('NFC')
      .toLowerCase()
      .trim()
      .replace(/[‐‑‒–—―]/g, ' ') // hyphens / dashes → space
      .replace(/chamo-me/g, 'chamo me')
      .replace(/[?!.,;:…¡¿«»"'_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

/** Join STT splits: «igual mente» → «igualmente». */
export function normalizeSpokenJoined(raw: string): string {
  return normalizeSpoken(raw).replace(/\s+/g, '');
}

const HARMLESS_LEAD = /^(eu|ola|oi)\s+/;

/** Drop one leading harmless token for exact spoken compare. */
export function stripLeadingHarmless(spokenNorm: string): string {
  return spokenNorm.replace(HARMLESS_LEAD, '').trim();
}

/**
 * True when the transcript matches an accepted answer under spoken rules
 * (hyphens, accents, STT word splits, leading eu/olá).
 */
export function spokenExactMatch(
  transcript: string,
  accepted: string[],
): string | null {
  const n = normalizeSpoken(transcript);
  const j = normalizeSpokenJoined(transcript);
  const n2 = stripLeadingHarmless(n);
  const j2 = n2.replace(/\s+/g, '');

  for (const a of accepted) {
    const an = normalizeSpoken(a);
    const aj = normalizeSpokenJoined(a);
    if (!an) continue;
    if (n === an || j === aj) return a;
    if (n2 === an || j2 === aj) return a;
  }
  return null;
}

/** Typed 100-shortcut: accents kept (case/punct/hyphen only). */
export function normalizeTypedExact(raw: string): string {
  return raw
    .normalize('NFC')
    .toLowerCase()
    .trim()
    .replace(/[‐‑‒–—―]/g, ' ')
    .replace(/[?!.,;:…¡¿«»"'_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function typedExactMatch(
  transcript: string,
  accepted: string[],
): string | null {
  const n = normalizeTypedExact(transcript);
  const n2 = stripLeadingHarmless(normalizeSpoken(transcript));
  // Prefer accent-preserving equality
  for (const a of accepted) {
    const an = normalizeTypedExact(a);
    if (an && n === an) return a;
  }
  // Leading eu/olá with accents still matching
  for (const a of accepted) {
    const an = normalizeTypedExact(a);
    if (an && normalizeTypedExact(n2) === an) return a;
  }
  return null;
}

/**
 * Typed answer matches an accepted form once accents are stripped, but not
 * with accents kept → accent_spelling only (no model).
 */
export function typedAccentOnlyMatch(
  transcript: string,
  accepted: string[],
): string | null {
  if (typedExactMatch(transcript, accepted)) return null;
  return spokenExactMatch(transcript, accepted);
}
