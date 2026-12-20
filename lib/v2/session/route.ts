import { isMostlyArabicScript } from '@/lib/v2/chat/teachRequest';
import { normalizeAr } from '@/lib/v2/convo/sideChannel/normalizeAr';

export type SessionTurnRoute =
  | 'teach:howto'
  | 'teach:why'
  | 'react_arabic'
  | 'not_understood'
  | 'chat';

const HOWTO_RE = /ازاي\s*اقول|como\s+se\s+diz|como\s+digo/i;
const WHY_RE = /ليه|يعني\s*ايه|الفرق|porqu[eê]|por\s+que/i;
const NOT_UNDERSTOOD_RE = /مش\s*فاهمه?|nao\s+percebi|não\s+percebi/i;

export function sessionRoute(text: string): SessionTurnRoute {
  const learner = text.trim();
  if (!learner) return 'chat';
  const folded = normalizeAr(learner);
  if (HOWTO_RE.test(folded) || HOWTO_RE.test(learner)) return 'teach:howto';
  if (WHY_RE.test(folded) || WHY_RE.test(learner)) return 'teach:why';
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
