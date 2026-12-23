import { BRAZILIAN_MAP } from '@/lib/v2/answers/classify';

/** Extra Brazilian forms from generation checks (not all in BRAZILIAN_MAP). */
const EXTRA_BRAZILIAN = [
  'ônibus',
  'onibus',
  'trem',
  'celular',
  'banheiro',
  'café da manhã',
  'cafe da manha',
  'bacana',
  'que bacana',
  'legal',
  'torcer',
  'torço',
  'torce',
  'vocês',
  'voces',
];

const ENGLISH_WORDS = [
  'the',
  'you',
  'please',
  'thanks',
  'thank',
  'hello',
  'sorry',
  'what',
  'where',
  'how',
  'yes',
  'okay',
  'ok',
  'right',
  'left',
  'turn',
];

/** Phase-1 Module A reaction cap (09 §5.3). */
export const CONVO_REACTION_MAX_WORDS = 8;

export type ConvoOutputIssue = 'brazilian' | 'english' | 'length';

/** Unicode-aware whole-lemma match (ASCII `\b` breaks on ô / ê / ç). */
function hasBrazilianLemma(hay: string, lemma: string): boolean {
  if (lemma.includes(' ')) return hay.includes(lemma);
  return new RegExp(
    `(^|[^\\p{L}\\p{N}_])${escapeRe(lemma)}(?=[^\\p{L}\\p{N}_]|$)`,
    'iu',
  ).test(hay);
}

export function findBrazilianLeak(text: string): string | null {
  const lower = text.toLowerCase();
  for (const br of Object.keys(BRAZILIAN_MAP)) {
    if (hasBrazilianLemma(lower, br)) return br;
  }
  for (const br of EXTRA_BRAZILIAN) {
    if (hasBrazilianLemma(lower, br)) return br;
  }
  // Sentence-initial você (generationChecks rule)
  if (/^\s*você\b/iu.test(text)) return 'você';
  return null;
}

/** Free-chat rewrite note when a Brazilian lemma slips into Nour's reply. */
export function brazilianRegenNote(lemma: string): string {
  return (
    `REWRITE: your previous reply used the Brazilian form «${lemma}». ` +
    `Rewrite the whole reply in European Portuguese only (Portugal). ` +
    `Never use legal, torcer, você, or vocês with the learner — use tu / fixe / giro / apoiar. ` +
    `Keep the same <pt>…</pt> rules.`
  );
}

export function findEnglishLeak(text: string): string | null {
  const words = text.toLowerCase().match(/[a-z']+/g) ?? [];
  for (const w of words) {
    if (ENGLISH_WORDS.includes(w)) return w;
  }
  return null;
}

export function wordCount(text: string): number {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Words that look "unknown" for معناها؟ — Latin tokens not in a tiny
 * allowlist of common A1 function words. Never causes regenerate.
 */
const KNOWN_TINY = new Set([
  'a',
  'o',
  'as',
  'os',
  'de',
  'do',
  'da',
  'e',
  'ou',
  'não',
  'sim',
  'eu',
  'tu',
  'ele',
  'ela',
  'um',
  'uma',
  'em',
  'no',
  'na',
  'por',
  'para',
  'com',
  'obrigado',
  'obrigada',
  'olá',
  'oi',
  'hmm',
  'ah',
  'ok',
]);

export function findUnknownWords(
  text: string,
  knownExtra: string[] = [],
): string[] {
  const extra = new Set(knownExtra.map((w) => w.toLowerCase()));
  const words = text.match(/[\p{L}']+/gu) ?? [];
  const out: string[] = [];
  for (const w of words) {
    const lower = w.toLowerCase();
    if (KNOWN_TINY.has(lower) || extra.has(lower)) continue;
    // Skip if it looks like a candidate id fragment
    if (/^q_/.test(lower)) continue;
    out.push(w);
  }
  return out;
}

/**
 * Shared PT/AR script guards for all model outputs (learn-fix-2 M2).
 */

/** CJK Unified Ideographs + Hangul + Hiragana/Katakana. */
const CJK_RE =
  /[\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF]/u;

/** Cyrillic. */
const CYRILLIC_RE = /[\u0400-\u04FF]/u;

/** Arabic script (incl. presentation forms). */
const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/u;

/**
 * Letters that are neither Latin nor Arabic (excludes marks/emoji/digits/punct).
 * Catches Greek, Hebrew, Thai, Devanagari, etc.
 */
const OTHER_LETTER_RE =
  /(?![A-Za-z\u00C0-\u024F\u1E00-\u1EFF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF])\p{L}/u;

export type ScriptIssue =
  | 'cjk'
  | 'cyrillic'
  | 'forbidden_script'
  | 'pt_not_latin'
  | 'ar_not_arabic';

/**
 * Split PT and AR on "AR:" wherever it appears (same line or new line).
 */
export function splitReactionAr(text: string): {
  reaction: string;
  ar: string | null;
} {
  const normalized = text.replace(/\r\n/g, '\n');
  // Prefer newline form, else first AR: anywhere.
  const line = normalized.match(/^([\s\S]*?)\n\s*AR\s*:\s*([\s\S]*)$/im);
  if (line) {
    return {
      reaction: (line[1] ?? '').replace(/^\s*\[[^\]]*\]\s*/, '').trim(),
      ar: (line[2] ?? '').trim(),
    };
  }
  const anywhere = normalized.match(/^([\s\S]*?)\s*AR\s*:\s*([\s\S]+)$/i);
  if (anywhere) {
    return {
      reaction: (anywhere[1] ?? '').replace(/^\s*\[[^\]]*\]\s*/, '').trim(),
      ar: (anywhere[2] ?? '').trim(),
    };
  }
  return {
    reaction: normalized.replace(/^\s*\[[^\]]*\]\s*/, '').trim(),
    ar: null,
  };
}

export function findForbiddenScript(text: string): ScriptIssue | null {
  if (!text) return null;
  if (CJK_RE.test(text)) return 'cjk';
  if (CYRILLIC_RE.test(text)) return 'cyrillic';
  if (OTHER_LETTER_RE.test(text)) return 'forbidden_script';
  return null;
}

/** PT body: Latin letters (+ accents) + emoji/punct; no Arabic/CJK/Cyrillic. */
export function checkPtScript(text: string): ScriptIssue | null {
  const forbidden = findForbiddenScript(text);
  if (forbidden) return forbidden;
  if (ARABIC_RE.test(text)) return 'pt_not_latin';
  return null;
}

/** AR body must contain Arabic and no Latin letters / CJK / Cyrillic. */
export function checkArScript(text: string): ScriptIssue | null {
  if (!text.trim()) return 'ar_not_arabic';
  if (!ARABIC_RE.test(text)) return 'ar_not_arabic';
  if (CJK_RE.test(text)) return 'cjk';
  if (CYRILLIC_RE.test(text)) return 'cyrillic';
  // Latin letters in AR line (except allowed digits/punct) → reject
  if (/[A-Za-z]/.test(text)) return 'ar_not_arabic';
  if (OTHER_LETTER_RE.test(text.replace(ARABIC_RE, ''))) {
    return 'forbidden_script';
  }
  return null;
}

export function scriptIssueReason(issue: ScriptIssue): string {
  switch (issue) {
    case 'cjk':
      return 'remove Chinese/Japanese/Korean characters; use Portuguese and Arabic only';
    case 'cyrillic':
      return 'remove Cyrillic characters; use Portuguese and Arabic only';
    case 'forbidden_script':
      return 'use only Latin (Portuguese) and Arabic scripts';
    case 'pt_not_latin':
      return 'the Portuguese line must be Latin script only';
    case 'ar_not_arabic':
      return 'the AR: line must be Arabic script only';
  }
}
