/**
 * Re-export pure classifier from shared (MB4 lift).
 * Egyptian coach copy stays here — content/UI, not classifier logic.
 */
export {
  MIN_SPEECH_DURATION_MS,
  PEAK_SILENCE_THRESHOLD,
  UNCLEAR_BEFORE_TYPE,
  classifySpeechResult,
  isMostlyArabic,
  nextUnclearState,
  type SpeechClassifyInput,
  type SpeechClassifyKind,
  type SpeechClassifyResult,
  type SpeechExpectLang,
} from '@a-z-talkie/shared/speech';

export const UNCLEAR_COACH_EG = 'مسمعتش كلام واضح. جرب تاني.';
export const ARABIC_COACH_EG = 'قولها بالبرتغالي 🙂';
export const PREFER_TYPE_LABEL_EG = 'اكتبها بدل ما تقولها';
export const LISTENING_EG = 'بسمعك…';
export const TRANSCRIBING_EG = 'بكتب اللي قلته…';
export const CANT_SPEAK_EG = 'مش قادر أتكلم دلوقتي';
