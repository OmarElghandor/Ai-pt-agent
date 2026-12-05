import { stripPtTransliteration } from '../parsePtSpans';
import { isGuidedTemplateLine } from './guided';

const ARABIC_IN_PT_RE =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const ARABIC_IN_PT_GLOBAL_RE =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+/g;

/** Meta / UI-talk lines we never want in lesson replies. */
const META_LINE_RE =
  /هيجيلك\s*(كارت|التاسك|تاسك)|دلوقتي\s*(كارت|هتلاقي)|الكارت\s*تحت|هتشوف\s*كارت|قول\s*الكلمة\s*الصحيحة\s*لما\s*يظهر|لما\s*يظهر\s*في\s*الكارت|I'll\s+send\s+you\s+a\s+card|here's\s+a\s+task\s+card/i;

/** Drop Arabic letters that leaked inside `<pt>…</pt>`. */
export function stripArabicInsidePt(text: string): string {
  return text.replace(/<pt>([\s\S]*?)<\/pt>/gi, (_full, inner: string) => {
    if (!ARABIC_IN_PT_RE.test(inner)) return `<pt>${inner}</pt>`;
    const cleaned = inner
      .replace(ARABIC_IN_PT_GLOBAL_RE, '')
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+([?!,.;:])/g, '$1')
      .replace(/,\s*$/g, '')
      .trim();
    return cleaned ? `<pt>${cleaned}</pt>` : '';
  });
}

/**
 * Model invents its own “try saying…” prompts — strip on lesson turns.
 * Task cards come from code only.
 */
const MODEL_TASK_LINE_RE =
  /^(جر[ّب]+|جرب)\s*تقول|tenta(\s+dizer|\s+dizeres)?\b|experimenta\b|agora\s+tenta\b|try\s+saying\b|agora\s+digo\b|onde\s+[eé]\s+que\s+fica\?/i;

/** Allowed praise on correct turns (punctuation-tolerant). */
const ALLOWED_PRAISE_RE =
  /^(isso|boa|muito\s+bem|perfeito)!?\.?$/i;

/**
 * Strip pronunciation leftovers + meta card lines + model-written tasks
 * + code-owned guided templates the model echoed.
 */
export function stripLessonReplyNoise(text: string): string {
  const cleaned = stripArabicInsidePt(stripPtTransliteration(text));
  const kept = cleaned
    .split('\n')
    .filter((line) => {
      const t = line.trim();
      if (!t) return true;
      if (META_LINE_RE.test(t)) return false;
      if (MODEL_TASK_LINE_RE.test(t)) return false;
      if (isGuidedTemplateLine(t)) return false;
      return true;
    });
  const joined = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return joined || cleaned.trim();
}

function innerPt(line: string): string | null {
  const m = line.match(/<pt>([\s\S]*?)<\/pt>/i);
  if (m) return m[1]!.trim();
  // All-Latin line with no Egyptian letters
  if (!/[\u0600-\u06FF]/.test(line) && /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(line)) {
    return line.replace(/<\/?pt>/gi, '').trim();
  }
  return null;
}

/**
 * On block-roll: keep Egyptian recap / why lines and teach-item gloss lines
 * (`eg = <pt>tl</pt>`). Drop stray pure-PT conversation («Sim, o museu é longe!»).
 */
export function stripBlockRollPortuguese(text: string): string {
  const cleaned = stripLessonReplyNoise(text);
  const kept: string[] = [];
  for (const line of cleaned.split('\n')) {
    const t = line.trim();
    if (!t) {
      kept.push(line);
      continue;
    }
    // Teach gloss lines from the code template or model restatements.
    if (/=\s*<pt>/i.test(t) || /^\d+\.\s*<pt>/i.test(t)) {
      kept.push(line);
      continue;
    }
    const pt = innerPt(t);
    if (pt != null && !/[\u0600-\u06FF]/.test(t)) {
      // Pure Portuguese sentence — drop on block roll.
      continue;
    }
    kept.push(line);
  }
  const joined = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return joined || cleaned.trim();
}

/**
 * On `correct` turns: keep Egyptian lines; keep at most one allowed praise
 * <pt> line (Isso! / Boa! / Muito bem! / Perfeito!); drop any other PT.
 */
export function stripCorrectTurnPortuguese(text: string): string {
  const cleaned = stripLessonReplyNoise(text);
  let keptPraise = false;
  const kept: string[] = [];
  for (const line of cleaned.split('\n')) {
    const t = line.trim();
    if (!t) {
      kept.push(line);
      continue;
    }
    const pt = innerPt(t);
    if (pt == null) {
      // Egyptian / mix without being a pure PT line — keep
      // But if the whole line is wrapped in one <pt>…</pt> only, pt is set.
      if (/<pt>/i.test(t) && /[\u0600-\u06FF]/.test(t)) {
        // Mixed EG+PT teacher line — on correct turns we prefer no extra PT teaching;
        // drop lines that still contain <pt> besides allowed praise-only lines.
        // Keep pure Egyptian (no <pt>).
        continue;
      }
      kept.push(line);
      continue;
    }
    const normalized = pt.replace(/[!!.]+$/g, '').trim();
    if (!keptPraise && ALLOWED_PRAISE_RE.test(normalized)) {
      keptPraise = true;
      kept.push(`<pt>${pt.replace(/[.]+$/g, '').replace(/!+$/g, '!')}</pt>`);
      continue;
    }
    // Drop other Portuguese
  }
  const joined = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return joined || cleaned.trim();
}
