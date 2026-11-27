import { normalizeAr } from './normalizeAr';
import { isTopicRequestText } from './topicRequest';
import { loadTopicsFile } from '@/lib/v2/convo/topics';

export type ExplainKind = 'howto' | 'meaning' | 'why' | 'rule' | 'unknown';

export type ExplainRequest = {
  kind: ExplainKind;
  /** Original trimmed learner text. */
  text: string;
  /** Best-effort extracted focus (word / phrase after the trigger). */
  focus: string;
};

function matchesTopicTitleNoun(text: string): boolean {
  const file = loadTopicsFile();
  const norm = normalizeAr(text);
  for (const theme of file.themes) {
    for (const topic of theme.topics) {
      const ar = normalizeAr(topic.title_ar);
      if (ar && norm.includes(ar)) return true;
      const tl = topic.title_tl.toLowerCase();
      if (tl && text.toLowerCase().includes(tl)) return true;
    }
    const themeAr = normalizeAr(theme.title_ar);
    if (themeAr && norm.includes(themeAr)) return true;
  }
  return false;
}

/** «يعني إيه X» / «إيه معنى X» / «ما معنى». */
const MEANING_RE =
  /يعني\s*ايه|ايه\s*معنى|ما\s*معنى|معناها\s*\S+|معنى\s+\S+|what\s+does\s+\S+\s+mean|meaning\s+of/i;

/** «ليه …» / why is it like this. */
const WHY_RE = /ليه/;

/** Grammar / conjugation / compare — not «عايز أتعلم …». */
// Note: normalizeAr maps ى→ي so «امتى» becomes «امتي».
const RULE_RE =
  /(المضارع|الماضي|المستقبل|بتاع\s+\w+|امتي\s*(استخدم|اقول|نقول)|الفرق\s*بين|قاعده|قاعده|قاعدة|conjug|ser\s+vs\s+estar|vs\s+estar)/i;

/** «إزاي أقول …» / how do I say / ask the price. */
const HOWTO_RE =
  /(ازاي|ازاى|كيف)\s*(اقول|نقول|بيقولوا|بقول)|عايزه?\s*اسال|اسال\s*.*بكام|دي\s*بكام|بكام\s*\؟?|how\s+(do\s+i|can\s+i|to)\s+say|how\s+do\s+you\s+say|how\s+much\s+is/i;

/** Question-ish Arabic that didn't match a kind. */
const QUESTIONISH_RE =
  /(ليه|ازاي|ازاى|كيف|امتى|ايه|هل|ماذا|لماذا|what|why|when|how)\b/i;

function extractFocus(norm: string, triggers: RegExp[]): string {
  for (const re of triggers) {
    const m = norm.match(re);
    if (!m) continue;
    const after = norm.slice((m.index ?? 0) + m[0].length).trim();
    if (after) return after.slice(0, 80);
  }
  return '';
}

/**
 * Detect explain intents (v5 §3.5). Returns null when the message is not an
 * explain ask (including clear topic requests like «عايز أتعلم الاتجاهات»).
 * Run before the topic router when this returns a non-null value.
 */
export function detectExplainRequest(text: string): ExplainRequest | null {
  const raw = text.trim();
  if (!raw) return null;

  // Explicit learn-a-topic stays with the topic router — never a rule/howto.
  if (isTopicRequestText(raw) && !HOWTO_RE.test(normalizeAr(raw))) {
    return null;
  }
  // «عايز أتعلم …» even if somehow not caught above.
  const norm = normalizeAr(raw);
  if (/(عايزه?|عاوزه?)\s*(اتعلم|اعلم)\b/.test(norm)) {
    return null;
  }

  if (MEANING_RE.test(norm) || MEANING_RE.test(raw)) {
    return {
      kind: 'meaning',
      text: raw,
      focus: extractFocus(norm, [
        /يعني\s*ايه\s*/,
        /ايه\s*معنى\s*/,
        /ما\s*معنى\s*/,
        /معناها\s*/,
        /معنى\s+/,
      ]),
    };
  }

  if (WHY_RE.test(norm) || WHY_RE.test(raw) || /^ليه\b/.test(norm)) {
    return {
      kind: 'why',
      text: raw,
      focus: extractFocus(norm, [/^ليه\s*/]),
    };
  }

  if (RULE_RE.test(norm) || RULE_RE.test(raw)) {
    return {
      kind: 'rule',
      text: raw,
      focus: extractFocus(norm, [
        /المضارع\s*(بتاع\s*)?/,
        /امتي\s*(استخدم|اقول|نقول)\s*/,
        /الفرق\s*بين\s*/,
      ]),
    };
  }

  if (HOWTO_RE.test(norm) || HOWTO_RE.test(raw)) {
    // «ازاي اقول الاتجاهات» with a catalogue title → topic, not howto.
    if (matchesTopicTitleNoun(raw)) {
      return null;
    }
    return {
      kind: 'howto',
      text: raw,
      focus: extractFocus(norm, [
        /(ازاي|ازاى|كيف)\s*(اقول|نقول|بيقولوا|بقول)\s*/,
      ]),
    };
  }

  // Unmatched Arabic/English question → unknown (still explain path).
  const hasArabic = /[\u0600-\u06FF]/.test(raw);
  if (hasArabic && QUESTIONISH_RE.test(norm)) {
    return { kind: 'unknown', text: raw, focus: '' };
  }

  return null;
}

/** True when this should short-circuit the topic router. */
export function isExplainBeforeTopic(
  req: ExplainRequest | null,
): req is ExplainRequest {
  return (
    req != null &&
    (req.kind === 'howto' ||
      req.kind === 'why' ||
      req.kind === 'rule' ||
      req.kind === 'unknown' ||
      req.kind === 'meaning')
  );
}
