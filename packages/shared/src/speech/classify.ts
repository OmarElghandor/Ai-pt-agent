/** Pure speech classifier (22-speech-answers §3) — shared by web + mobile. */

export const MIN_SPEECH_DURATION_MS = 600;
export const PEAK_SILENCE_THRESHOLD = 6;
export const UNCLEAR_BEFORE_TYPE = 2;

export type SpeechExpectLang = 'pt' | 'en' | 'de' | 'ar' | 'any';

export type SpeechClassifyInput = {
  durationMs: number;
  /** Max |sample - 128| (web) or mapped metering; null if not measured. */
  peakLevel: number | null;
  transcript: string;
  expectLang?: SpeechExpectLang;
};

export type SpeechClassifyKind = 'ok' | 'unclear' | 'arabic';

export type SpeechClassifyResult = {
  kind: SpeechClassifyKind;
  reason?: 'too_short' | 'silent' | 'empty' | 'artefact' | 'arabic';
};

const ARABIC_RE = /[\u0600-\u06FF]/
const LATIN_RE = /[A-Za-zÀ-ÿ]/

const ARTEFACT_EXACT = new Set(
  [
    'obrigado',
    'obrigado.',
    'obrigada',
    'obrigada.',
    'legendas',
    'legendas.',
    'legendas pelo amara',
    'legendas pelo amara.',
    'legendas pela amara',
    'thanks for watching',
    'thank you for watching',
    'subscribe',
    'thanks',
    'thank you',
    '.',
    '…',
    '...',
  ].map((s) => s.toLowerCase()),
);

function normalizeArtefact(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ');
}

export function isSilenceArtefact(transcript: string): boolean {
  const t = normalizeArtefact(transcript);
  if (!t) return true;
  if (ARTEFACT_EXACT.has(t)) return true;
  if (t.startsWith('legendas')) return true;
  if (t.startsWith('thanks for watching')) return true;
  if (t.startsWith('thank you for watching')) return true;
  return false;
}

export function isArabicOnly(answer: string): boolean {
  const t = answer.trim();
  if (!t) return false;
  return ARABIC_RE.test(t) && !LATIN_RE.test(t);
}

export function isMostlyArabic(transcript: string): boolean {
  const t = transcript.trim();
  if (!t) return false;
  if (isArabicOnly(t)) return true;
  const arabic = (t.match(new RegExp(ARABIC_RE, 'g')) ?? []).length;
  const latin = (t.match(new RegExp(LATIN_RE, 'g')) ?? []).length;
  if (arabic === 0) return false;
  return arabic >= 3 && arabic >= latin * 2;
}

/** Target languages where answering in Arabic is the wrong language. */
function expectsNonArabic(expect: SpeechExpectLang): boolean {
  return expect === 'pt' || expect === 'en' || expect === 'de';
}

export function classifySpeechResult(
  input: SpeechClassifyInput,
): SpeechClassifyResult {
  const expect = input.expectLang ?? 'pt';
  const text = input.transcript.trim();

  if (input.durationMs < MIN_SPEECH_DURATION_MS) {
    return { kind: 'unclear', reason: 'too_short' };
  }
  if (input.peakLevel != null && input.peakLevel < PEAK_SILENCE_THRESHOLD) {
    return { kind: 'unclear', reason: 'silent' };
  }
  if (!text) {
    return { kind: 'unclear', reason: 'empty' };
  }
  if (isSilenceArtefact(text)) {
    return { kind: 'unclear', reason: 'artefact' };
  }
  if (expectsNonArabic(expect) && isMostlyArabic(text)) {
    return { kind: 'arabic', reason: 'arabic' };
  }
  return { kind: 'ok' };
}

export function nextUnclearState(prevCount: number): {
  count: number;
  preferType: boolean;
} {
  const count = prevCount + 1;
  return { count, preferType: count >= UNCLEAR_BEFORE_TYPE };
}

/**
 * Map expo-audio recorder metering (≈ dB, often −160…0) onto the web
 * AnalyserNode-style peakLevel scale used by classifySpeechResult.
 */
export function meteringDbToPeakLevel(meteringDb: number | null | undefined): number | null {
  if (meteringDb == null || !Number.isFinite(meteringDb)) return null;
  // −50 dB ≈ near silence → below PEAK_SILENCE_THRESHOLD; −20 dB ≈ speech.
  return Math.max(0, meteringDb + 50);
}
