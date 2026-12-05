import { normalizeAr } from '@/lib/v2/convo/sideChannel/normalizeAr';
import type { ChatLastExplained } from './types';

const ARABIC_RE =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

function stripTags(s: string): string {
  return s.replace(/<\/?pt>/gi, '').trim();
}

/** Quoted Latin / PT from the learner line (word or short phrase). */
function quotedLatin(learnerText: string): string | null {
  const m = learnerText.match(
    /["“”«»]([^"“”«»]*[A-Za-zÀ-ÖØ-öø-ÿ][^"“”«»]*)["“”«»]/,
  );
  if (m?.[1]?.trim()) return m[1].trim();
  // Bare Latin token after معنى / يعني
  const bare = learnerText.match(
    /(?:معنى|معني|يعني\s+ايه|يعني\s+إيه)\s+(?:كلمة\s+)?([A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'\-]*)/i,
  );
  if (bare?.[1]) return bare[1];
  return null;
}

/** `قصدك mesmo 👍` correction line → item. */
function correctedItem(reply: string): string | null {
  const m = reply.match(/قصدك\s+([A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'\-]*)/u);
  return m?.[1]?.trim() || null;
}

/**
 * Last full-sentence `<pt>…</pt>` line (how-to Sentence bubble), else any
 * substantial PT span that looks like a sentence.
 */
function sentenceFromReply(reply: string): string | null {
  const lines = reply.split(/\n+/);
  let lastSentence: string | null = null;
  for (const raw of lines) {
    const t = raw.trim();
    if (!t) continue;
    const m = t.match(/^<pt>([\s\S]*?)<\/pt>\s*$/i);
    if (!m) continue;
    const inner = m[1]!.trim();
    if (!inner || ARABIC_RE.test(inner)) continue;
    // Prefer full sentences; keep short phrases as fallback.
    if (/[.!?…]$/.test(inner) || /\s/.test(inner)) {
      lastSentence = inner;
    } else if (!lastSentence) {
      lastSentence = inner;
    }
  }
  return lastSentence;
}

/**
 * Arabic intent the learner was trying to express / ask about.
 * Strips common how-to prefixes; falls back to the Arabic bits of the message.
 */
function learnerWanted(learnerText: string): string {
  const t = learnerText.trim();
  if (!t) return '';
  const folded = normalizeAr(t);
  // كيف/إزاي أقول … → the part after
  let m = folded.match(
    /(?:ازاي\s+اقول|ازاي\s+نقول|عايز\s+اقول|عايزة\s+اقول)\s*(.+)$/u,
  );
  if (m?.[1]?.trim()) {
    return m[1].replace(/[؟?]+$/u, '').trim().slice(0, 120);
  }
  // Situation without explicit how-to prefix — keep Arabic-only slice
  const arabicOnly = t
    .replace(/["“”«»][^"“”«»]*[A-Za-zÀ-ÖØ-öø-ÿ][^"“”«»]*["“”«»]/g, ' ')
    .replace(/[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'\-]*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (arabicOnly && ARABIC_RE.test(arabicOnly)) {
    return arabicOnly.replace(/[؟?]+$/u, '').trim().slice(0, 120);
  }
  return t.slice(0, 120);
}

/**
 * After a successful explain turn, capture what was explained + what the
 * learner wanted — stored on the session for the next explain trailer.
 */
export function extractLastExplained(
  learnerText: string,
  reply: string,
): ChatLastExplained | null {
  const item =
    correctedItem(reply) ||
    sentenceFromReply(reply) ||
    quotedLatin(learnerText) ||
    null;
  if (!item) return null;
  const wanted = learnerWanted(learnerText);
  return {
    item: stripTags(item).slice(0, 160),
    learner_wanted: wanted || item.slice(0, 120),
  };
}
