import { isArabicOnly } from '@/lib/v2/answers/arabicOnly';
import { isSilenceArtefact } from './silenceArtefacts';

/** Min recording length before we trust the clip (22 §3). */
export const MIN_SPEECH_DURATION_MS = 600;

/**
 * Peak amplitude on AnalyserNode time-domain (0–128 = silence mid).
 * Below this → treat as silence even if Whisper invents text.
 */
export const PEAK_SILENCE_THRESHOLD = 6;

export type SpeechExpectLang = 'pt' | 'ar' | 'any';

export type SpeechClassifyInput = {
  durationMs: number;
  /** Max |sample - 128| seen while recording; null if not measured. */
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

/** Mostly Arabic letters with little/no Latin — PT answer expected. */
export function isMostlyArabic(transcript: string): boolean {
  const t = transcript.trim();
  if (!t) return false;
  if (isArabicOnly(t)) return true;
  const arabic = (t.match(new RegExp(ARABIC_RE, 'g')) ?? []).length;
  const latin = (t.match(new RegExp(LATIN_RE, 'g')) ?? []).length;
  if (arabic === 0) return false;
  return arabic >= 3 && arabic >= latin * 2;
}

/**
 * Pure classifier for a finished recording + STT text.
 * `unclear` / `arabic` are not attempts (22 §3).
 */
export function classifySpeechResult(
  input: SpeechClassifyInput,
): SpeechClassifyResult {
  const expect = input.expectLang ?? 'pt';
  const text = input.transcript.trim();

  if (input.durationMs < MIN_SPEECH_DURATION_MS) {
    return { kind: 'unclear', reason: 'too_short' };
  }
  if (
    input.peakLevel != null &&
    input.peakLevel < PEAK_SILENCE_THRESHOLD
  ) {
    return { kind: 'unclear', reason: 'silent' };
  }
  if (!text) {
    return { kind: 'unclear', reason: 'empty' };
  }
  if (isSilenceArtefact(text)) {
    return { kind: 'unclear', reason: 'artefact' };
  }
  if (expect === 'pt' && isMostlyArabic(text)) {
    return { kind: 'arabic', reason: 'arabic' };
  }
  return { kind: 'ok' };
}

export const UNCLEAR_COACH_EG = 'مسمعتش كلام واضح. جرب تاني.';
export const ARABIC_COACH_EG = 'قولها بالبرتغالي 🙂';
export const PREFER_TYPE_LABEL_EG = 'اكتبها بدل ما تقولها';
export const LISTENING_EG = 'بسمعك…';
export const TRANSCRIBING_EG = 'بكتب اللي قلته…';
export const CANT_SPEAK_EG = 'مش قادر أتكلم دلوقتي';

/** After this many unclear tries, offer typing. */
export const UNCLEAR_BEFORE_TYPE = 2;

export function nextUnclearState(prevCount: number): {
  count: number;
  preferType: boolean;
} {
  const count = prevCount + 1;
  return { count, preferType: count >= UNCLEAR_BEFORE_TYPE };
}
