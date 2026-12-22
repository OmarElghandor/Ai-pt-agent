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
  return (
    route === 'react_arabic' ||
    route === 'not_understood' ||
    route === 'chat'
  );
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
    return [
      'The learner wrote in Arabic (or mostly Arabic).',
      'Accept the meaning as valid for the current step — do not treat it as wrong.',
      'Explicitly give the correct Portuguese equivalent in <pt> tags (one sentence or phrase per tag — never nest <pt>, and never put Arabic letters inside <pt>).',
      'Ask him to repeat that Portuguese (e.g. <pt>Repete: está calor.</pt>).',
      'Example shape: <pt>Sim, está calor.</pt> "حر" <pt>em português é "está calor".</pt> \\n <pt>Repete: está calor.</pt>',
      'End with exactly one plain-text Egyptian Arabic line (NO <pt> tags anywhere on that line) that accurately translates ALL Portuguese sentences in this reply — including every question and the full Repete:/Diz: prompt — in the same tense. Keep the Portuguese phrase verbatim after كرر:/قول: and inside quotes (never translate words inside it, e.g. write كرر: está calor., NOT está حر.).',
      'Do not move to a new concept until he repeats the Portuguese correctly.',
      'Stay strictly on the current topic; do not ask for name, country, or personal info unless already in the notebook and relevant.',
      'Do not use the Build format.',
      'If he asked whether you remember a fact, answer from the facts list, then continue the accept → Portuguese → repeat flow when teaching a word.',
    ].join(' ');
  }
  if (route === 'chat') {
    return [
      'If you asked him to repeat a word/phrase X and he got it wrong or close-but-wrong (including wrong letters or wrong/extra/missing accents like "invérno" vs "inverno" or "néve" vs "neve"): reply ONLY with <pt>Quase. Não é "«wrong»". É "«X»".</pt> \\n <pt>Repete: «X».</pt> plus one plain-text Egyptian Arabic translation line (NO <pt> tags on that line). Do not introduce a new word in that correction reply.',
      'If you asked him to repeat X and he replied with a DIFFERENT valid topic word Y instead of X: briefly acknowledge Y and redirect back to X (<pt>Sim, «Y» é outra palavra do tema. Agora repete: «X».</pt>) plus the plain-text Egyptian translation line.',
      'If the repetition is correct (or accepted): praise briefly (Muito bem, Perfeito, Isso!, Excelente), then teach exactly one next concept/word in the current layer and ask him to say it (Diz: … . / Repete: … .). If all core words in the current layer are done, give a short recap of the practiced words and ask <pt>Queres continuar?</pt>.',
      'Keep replies short and strictly inside the current topic. Do not ask for name, country, or personal info unless already in the notebook and relevant. Never invent learner facts.',
      'Always end with exactly one plain-text Egyptian Arabic line (NO <pt> tags anywhere on that line) that accurately translates ALL Portuguese sentences in this reply — including every question and the full Repete:/Diz: prompt — in the same tense (present stays present, e.g. «دلوقتي» not «كان»). Keep the Portuguese phrase verbatim after كرر:/قول: and inside quotes (never está حر.).',
      'Never nest <pt> tags — one Portuguese sentence or phrase per <pt>…</pt> pair, and never put Arabic letters inside <pt>.',
      'Country names like Egito are fine in teaching sentences (No Egito está calor no verão); never claim he lives there.',
    ].join(' ');
  }
  return null;
}
