import { isMostlyArabicScript } from '@/lib/v2/chat/teachRequest';
import { normalizeAr } from '@/lib/v2/convo/sideChannel/normalizeAr';

export type SessionTurnRoute =
  | 'teach:howto'
  | 'teach:why'
  | 'react_arabic'
  | 'not_understood'
  | 'chat';

const HOWTO_RE = /ازاي\s*اقول|como\s+se\s+diz|como\s+digo/i;
const FRANCO_HOW_RE = /\b(ezzay|izay|ezay|azay)\b/i;
const FRANCO_SAY_RE = /\b(a2ol|a2oul|akol|a2ool)\b/i;
const WHY_AR_RE = /ليه|يعني\s*ايه|الفرق/;
const NOT_UNDERSTOOD_RE = /مش\s*فاهمه?|nao\s+percebi|não\s+percebi/i;

function isWhyQuestion(learner: string, folded: string): boolean {
  if (WHY_AR_RE.test(folded) || WHY_AR_RE.test(learner)) return true;
  if (/\bporquê\b/i.test(learner)) return true;
  const trimmed = learner.trim();
  if (/^por\s+que\b/i.test(trimmed) && /\?/.test(trimmed)) return true;
  if (/porque\s+é\s+que/i.test(trimmed) && /\?\s*$/.test(trimmed)) return true;
  return false;
}

function isFrancoHowto(learner: string): boolean {
  return FRANCO_HOW_RE.test(learner) && FRANCO_SAY_RE.test(learner);
}

export function sessionRoute(text: string): SessionTurnRoute {
  const learner = text.trim();
  if (!learner) return 'chat';
  const folded = normalizeAr(learner);
  if (HOWTO_RE.test(folded) || HOWTO_RE.test(learner) || isFrancoHowto(learner)) {
    return 'teach:howto';
  }
  if (isWhyQuestion(learner, folded)) return 'teach:why';
  if (NOT_UNDERSTOOD_RE.test(folded) || NOT_UNDERSTOOD_RE.test(learner)) {
    return 'not_understood';
  }
  if (isMostlyArabicScript(learner)) return 'react_arabic';
  return 'chat';
}

export function routeUsesTeachModel(route: SessionTurnRoute): boolean {
  return route === 'teach:howto' || route === 'teach:why';
}

export function routeAllowsOneEgyptian(route: SessionTurnRoute): boolean {
  return route === 'react_arabic' || route === 'not_understood';
}

export function routeInstruction(route: SessionTurnRoute): string | null {
  if (route === 'teach:howto') {
    return 'The learner asked how to say something. Use the Build format. Do not write a <task> tag.';
  }
  if (route === 'teach:why') {
    return 'The learner asked why. Give a short explanation in at most 3 Egyptian lines, plus one Portuguese example. Do not use the Build format.';
  }
  if (route === 'not_understood') {
    return 'The learner did not understand. Write one Egyptian line saying what you asked, then the same question in simpler Portuguese. No lists. No Build format.';
  }
  if (route === 'react_arabic') {
    return 'The learner wrote in Arabic. React to the meaning like a friend in one Egyptian line, then give one Portuguese line with what he said, then continue in Portuguese. Do not use the Build format. If he asked whether you remember a fact, answer from the facts list.';
  }
  return null;
}
