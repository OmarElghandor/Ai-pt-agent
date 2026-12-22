import { parsePtReply, type ChatLine } from '@/lib/v2/chat/parsePtSpans';
import {
  extractTranslationAr,
  isArabicTranslationLine,
} from '@/lib/v2/session/translationLine';

/** Return the Arabic translation for a Nour session message (structured field with legacy fallback). */
export function sessionTranslationFor(msg: {
  text: string;
  translation_ar?: string | null;
}): string | null {
  const direct = msg.translation_ar?.trim();
  if (direct) return direct;
  return extractTranslationAr(msg.text);
}

/**
 * Extract clean Portuguese-only ChatLines from a Nour session message so
 * VoiceStage captions and pt-PT TTS never speak Arabic words or leaked tokens.
 */
export function sessionPtLines(text: string): ChatLine[] {
  if (!text.trim()) return [];
  const parsed = parsePtReply(text);
  const out: ChatLine[] = [];
  for (const line of parsed) {
    if (line.kind === 'eg' || isArabicTranslationLine(line.text)) continue;
    const joined = line.spans
      .map((span) => (span.kind === 'eg' ? ' ' : span.text.replace(/<\/?pt>/gi, '')))
      .join('')
      .replace(/["«»]\s*["«»]/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/\s+([.,!?])/g, '$1')
      .trim();
    if (!joined) continue;
    out.push({
      kind: 'pt',
      spans: [{ kind: 'pt', text: joined }],
      text: joined,
    });
  }
  return out;
}

/** Single Portuguese string for pt-PT TTS playback on a Nour session bubble. */
export function sessionPtTextForAudio(text: string): string {
  return sessionPtLines(text)
    .map((line) => line.text)
    .join(' ')
    .trim();
}
