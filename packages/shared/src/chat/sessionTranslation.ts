import { parsePtReply, type ChatLine } from './parsePtSpans';

const ARABIC_CHAR_RE = /[\u0600-\u06FF]/g;
const LATIN_CHAR_RE = /[A-Za-zÀ-ÖØ-öø-ÿ]/g;
const STARTS_WITH_ARABIC_RE = /^[\s"'«»“”.,!؟?:;()\-–—]*[\u0600-\u06FF]/;
const QUOTED_RE = /["«“][^"»”]*["»”]/g;
const COLON_LATIN_TAIL_RE =
  /:\s*[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ0-9'''\-\s.,!?]*$/;

/**
 * True when a single reply line is an Egyptian Arabic translation line.
 * Handles correction lines whose quoted/target Portuguese phrases contain more
 * Latin characters than the surrounding Arabic words (e.g.
 * `تقريبًا. مش "o invérno". هي "o inverno". كرر: o inverno.`).
 */
export function isArabicTranslationLine(rawLine: string): boolean {
  const plain = rawLine.replace(/<\/?pt>/gi, '').trim();
  if (!plain) return false;
  const arabic = (plain.match(ARABIC_CHAR_RE) ?? []).length;
  if (arabic === 0) return false;
  const latin = (plain.match(LATIN_CHAR_RE) ?? []).length;
  if (arabic >= latin) return true;
  if (!STARTS_WITH_ARABIC_RE.test(plain)) return false;
  const withoutTargets = plain
    .replace(QUOTED_RE, ' ')
    .replace(COLON_LATIN_TAIL_RE, ' ');
  const remArabic = (withoutTargets.match(ARABIC_CHAR_RE) ?? []).length;
  const remLatin = (withoutTargets.match(LATIN_CHAR_RE) ?? []).length;
  return remArabic >= 2 && remArabic >= remLatin;
}

/**
 * Extract a clean plain-text Egyptian translation line (no <pt> tags) from a
 * session reply. Returns null if there is no translation line.
 */
export function extractTranslationAr(text: string): string | null {
  const lines = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (isArabicTranslationLine(lines[i]!)) {
      const cleaned = lines[i]!
        .replace(/<\/?pt>/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      return cleaned || null;
    }
  }
  return null;
}

/** Insert a fallback line right before the final Arabic translation line (if any). */
export function insertBeforeTranslationLine(
  text: string,
  lineToInsert: string,
): string {
  const lines = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const trIndex = [...lines]
    .map((line, index) => (isArabicTranslationLine(line) ? index : -1))
    .filter((index) => index >= 0)
    .at(-1);
  if (trIndex == null) {
    return [...lines, lineToInsert].join('\n').trim();
  }
  return [
    ...lines.slice(0, trIndex),
    lineToInsert,
    ...lines.slice(trIndex),
  ].join('\n');
}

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
      .map((span) =>
        span.kind === 'eg' ? ' ' : span.text.replace(/<\/?pt>/gi, ''),
      )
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
