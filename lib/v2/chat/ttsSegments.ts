import {
  NOUR_OMNI_SPEAKER,
  NOUR_PT_VOICE,
} from '@/lib/v2/chat/voices';
import type { ChatLine, ChatSpan, ChatSpanKind } from '@/lib/v2/chat/parsePtSpans';

/** Arabic script (including presentation forms). */
const ARABIC_RE =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;

export type TtsVoiceKind = 'pt' | 'eg';

export type TtsSegment = {
  /** Span index into `line.spans` (for highlight). */
  spanIndex: number;
  kind: TtsVoiceKind;
  /** Cleaned text sent to TTS. */
  text: string;
  /** Original span text used for on-screen word reveal. */
  displayText: string;
  /** Azure voice id (pt) or OmniTTS speaker (eg). */
  voiceId: string;
};

/** Strip Arabic-script characters from PT TTS text. */
export function stripArabicFromPt(text: string): string {
  return text.replace(ARABIC_RE, '').replace(/\s+/g, ' ').trim();
}

/**
 * Ordered TTS segments for a finished chat line.
 * Display spans stay unchanged; PT TTS text has lone Arabic letters stripped.
 * Portuguese spans use `line.ptVoiceId` when set (cast voices), else Nour.
 */
export function toTtsSegments(line: ChatLine): TtsSegment[] {
  const out: TtsSegment[] = [];
  const ptVoice = line.ptVoiceId?.trim() || NOUR_PT_VOICE;
  line.spans.forEach((span, spanIndex) => {
    const seg = spanToTtsSegment(span, spanIndex, ptVoice);
    if (seg) out.push(seg);
  });
  return out;
}

function spanToTtsSegment(
  span: ChatSpan,
  spanIndex: number,
  ptVoiceId: string,
): TtsSegment | null {
  if (span.kind === 'pt') {
    const text = stripArabicFromPt(span.text);
    if (!text) return null;
    return {
      spanIndex,
      kind: 'pt',
      text,
      displayText: span.text,
      voiceId: ptVoiceId,
    };
  }
  const text = span.text.trim();
  if (!text) return null;
  return {
    spanIndex,
    kind: 'eg',
    text,
    displayText: span.text,
    voiceId: NOUR_OMNI_SPEAKER,
  };
}

/** Stable cache key: voice id + text. */
export function ttsCacheKey(voiceId: string, text: string): string {
  return `${voiceId}\0${text}`;
}

/** Map span kind to TTS voice kind. */
export function spanKindToVoice(kind: ChatSpanKind): TtsVoiceKind {
  return kind === 'pt' ? 'pt' : 'eg';
}
