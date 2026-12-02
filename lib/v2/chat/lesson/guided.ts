import type { LearnerGenderLabel } from '../genderAddress';
import { formatTeachItemLines } from './trailer';
import type { ChatLessonItem } from './types';

export const GUIDED_PRACTICE_CUE = 'خلينا نستخدمهم سوا';

const INTRO_PREFIX = 'خلينا الأول نشوف الكلمات اللي هنحتاجها عشان نتكلم عن';
const RECAP_M_PREFIX = 'إنت كده بقيت عارف تقول';
const RECAP_F_PREFIX = 'إنتي كده بقيتي عارفة تقولي';
const TRANSITION_PREFIX = 'خلينا ننتقل لـ';

/** Ready-nudge / card-meta lines the model must not write. */
const READY_OR_META_RE =
  /^(يلا\s*(نجرب|نتمرن|نبدأ)|جاهز(ة)?\s*[؟!]?|قول(ي)?\s*الكلمة\s*الصحيحة|لما\s*يظهر\s*(في\s*)?(الكارت|التاسك)|هيجيلك\s*(كارت|التاسك)|دلوقتي\s*(كارت|هتلاقي)|الكارت\s*تحت|هتشوف\s*كارت|جر[ّب]+\s*تقول)/i;

export function guidedIntroLine(topicEg: string): string {
  return `${INTRO_PREFIX} ${topicEg.trim()}. هنبدأ بـ:`;
}

export function guidedPracticeCue(): string {
  return GUIDED_PRACTICE_CUE;
}

export function guidedBlockRecapLine(
  items: ChatLessonItem[],
  gender?: LearnerGenderLabel | null,
): string {
  const meanings = items
    .map((it) => it.eg.trim())
    .filter(Boolean)
    .join(' و ');
  if (gender === 'female') {
    return `${RECAP_F_PREFIX} ${meanings}`;
  }
  return `${RECAP_M_PREFIX} ${meanings}`;
}

export function guidedTransitionLine(nextTitleEg: string): string {
  return `${TRANSITION_PREFIX} ${nextTitleEg.trim()}`;
}

/** True when a line is (or mirrors) a code-owned guided template. */
export function isGuidedTemplateLine(line: string): boolean {
  const t = line.trim();
  if (!t) return false;
  if (t === GUIDED_PRACTICE_CUE) return true;
  if (t.startsWith(INTRO_PREFIX)) return true;
  if (t.startsWith(RECAP_M_PREFIX) || t.startsWith(RECAP_F_PREFIX)) return true;
  if (t.startsWith(TRANSITION_PREFIX)) return true;
  if (READY_OR_META_RE.test(t)) return true;
  // Gloss lines (`eg = <pt>tl</pt>`) are code-owned on teach/block-roll.
  if (/=\s*<pt>/i.test(t)) return true;
  if (/^\d+\.\s*<pt>/i.test(t)) return true;
  return false;
}

/**
 * At most one short Egyptian "why" from the model reply (already stripped of
 * noise / templates).
 */
export function pickOptionalWhyLine(reply: string): string | null {
  for (const line of reply.split(/\n+/)) {
    const t = line.trim();
    if (!t) continue;
    if (!/[\u0600-\u06FF]/.test(t)) continue;
    if (isGuidedTemplateLine(t)) continue;
    return t;
  }
  return null;
}

export function buildTeachStartGuidedLines(opts: {
  topicEg: string;
  items: ChatLessonItem[];
  bankNearNote?: string | null;
  whyLine?: string | null;
}): string {
  const parts: string[] = [];
  if (opts.bankNearNote?.trim()) parts.push(opts.bankNearNote.trim());
  parts.push(guidedIntroLine(opts.topicEg));
  const items = formatTeachItemLines(opts.items);
  if (items) parts.push(items);
  if (opts.whyLine?.trim()) parts.push(opts.whyLine.trim());
  parts.push(guidedPracticeCue());
  return parts.join('\n');
}

export function buildBlockRollGuidedLines(opts: {
  completedItems: ChatLessonItem[];
  nextTopicEg: string;
  nextTitleEg: string;
  nextItems: ChatLessonItem[];
  gender?: LearnerGenderLabel | null;
  whyLine?: string | null;
  giveAnswerTl?: string | null;
}): string {
  const parts: string[] = [];
  if (opts.giveAnswerTl?.trim()) {
    parts.push(`<pt>${opts.giveAnswerTl.trim()}</pt>`);
  }
  parts.push(guidedBlockRecapLine(opts.completedItems, opts.gender));
  parts.push(guidedTransitionLine(opts.nextTitleEg));
  parts.push(guidedIntroLine(opts.nextTopicEg));
  const items = formatTeachItemLines(opts.nextItems);
  if (items) parts.push(items);
  if (opts.whyLine?.trim()) parts.push(opts.whyLine.trim());
  parts.push(guidedPracticeCue());
  return parts.join('\n');
}
