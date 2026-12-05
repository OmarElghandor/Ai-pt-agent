import { normalizeAr } from '@/lib/v2/convo/sideChannel/normalizeAr';

const ARABIC_LETTER_RE =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;
const LATIN_LETTER_RE = /[A-Za-zÀ-ÖØ-öø-ÿ]/g;

const PT_HOWTO_RE = /como\s+se\s+diz|como\s+digo/i;
/** Why-questions only — never bare «porque» in a statement. */
const PT_WHY_Q_RE = /porqu[eê]|por\s+que\s+é\s+que/i;

export type TeachTurnInput = {
  learnerText: string;
  /** Ignored — sticky `<task>` routing removed (§3.2c). */
  lastAssistantText?: string | null;
  /** Ignored — sticky streak removed. */
  priorTeachStreak?: number;
  /** Ignored — sticky always off. Kept for call-site compat. */
  allowSticky?: boolean;
};

export type ExplanationTurnOpts = {
  /** True when the previous free-talk turn was an explanation. */
  priorExplanation?: boolean;
};

/** Among letters, Arabic count ≥ Latin and Arabic > 0. */
export function isMostlyArabicScript(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  const ar = (t.match(ARABIC_LETTER_RE) ?? []).length;
  const la = (t.match(LATIN_LETTER_RE) ?? []).length;
  return ar > 0 && ar >= la;
}

/** Portuguese howto / why-question teach requests (not Arabic keywords). */
export function isPortugueseTeachRequest(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  if (PT_HOWTO_RE.test(t)) return true;
  if (t.endsWith('?') && PT_WHY_Q_RE.test(t)) return true;
  return false;
}

/**
 * Mid-lesson / paused: a real request for a *new* topic (not any Arabic chat).
 * Folded Arabic keywords + PT howto. «ليه à؟» / football chat → false.
 */
export function isNewLessonRequest(text: string): boolean {
  const learner = text.trim();
  if (!learner) return false;
  if (isPortugueseTeachRequest(learner)) return true;
  const folded = normalizeAr(learner);
  // علّمني / علمني / عايز أتعلم / عايز اتعلم / إزاي أقول / ازاي اقول / ازاي نقول
  if (
    /(?:^|\s)(علمني|علميني|عايز\s+اتعلم|عايزة\s+اتعلم|ازاي\s+اقول|ازاي\s+نقول|ازاي\s+يقول)/u.test(
      folded,
    )
  ) {
    return true;
  }
  if (/como\s+(aprendo|estudo)/i.test(learner)) return true;
  return false;
}

/**
 * Short follow-ups right after an explain turn («اكتبلي مثال», «وضّح»…).
 * Alone they are not explain; with priorExplanation they are.
 */
export function isExplainFollowUp(text: string): boolean {
  const learner = text.trim();
  if (!learner) return false;
  const folded = normalizeAr(learner);
  return /اكتبلي\s+مثال|مثال\s+تاني|اشرح(?![ء-ي])|وضح(?![ء-ي])|يعني\s+ايه\s+دي/u.test(
    folded,
  );
}

function isStandaloneExplanation(text: string): boolean {
  const learner = text.trim();
  if (!learner) return false;
  if (isPortugueseTeachRequest(learner)) return true;
  if (isNewLessonRequest(learner)) return true;

  const folded = normalizeAr(learner);
  // يعني ايه / ايه معني / معني كلمه / معناه / معناها / الفرق / ليه / ازاي / مش فاهم
  // Avoid JS \\b with Arabic — use lookahead / space anchors instead.
  if (
    /يعني\s+ايه|ايه\s+معني|معني\s+كلمه|معناها(?![ء-ي])|معناه(?![ء-ي])|معني\s+ايه|الفرق\s+بين|ليه(?![ء-ي])|ليه\s+بنقول|امتى\s*(استخدم|اقول|نستخدم)?|ازاي(?![ء-ي])|مش\s+فاهم[ةه]?(?![ء-ي])|مش\s+عارف[ةه]?\s+اقول|عايز\s+اقول/u.test(
      folded,
    )
  ) {
    return true;
  }
  // Situation that needs a phrase: «محتاج اطلب…», «عايز اطلب…», «محتاج اقول…»
  if (
    /(?:محتاج|محتاجة|عايز|عايزة)\s+(اطلب|اقول|اسال|ادفع|احجز|اقولها)/u.test(
      folded,
    )
  ) {
    return true;
  }
  // «إمتى tu / você» style (PT pronouns inside Arabic question)
  if (/امتى/.test(folded) && /tu|voc[eê]|senhor/i.test(learner)) {
    return true;
  }
  // Mixed: Portuguese + Arabic meaning/why cue (e.g. «ايه معنى كلمة mesemo»)
  if (
    LATIN_LETTER_RE.test(learner) &&
    /ليه|يعني|ازاي|فاهم|معني|الفرق/u.test(folded)
  ) {
    return true;
  }
  // Arabic message containing a quoted Portuguese sentence
  if (
    ARABIC_LETTER_RE.test(learner) &&
    /["“”«»][^"“”«»]*[A-Za-zÀ-ÖØ-öø-ÿ][^"“”«»]*["“”«»]/.test(learner)
  ) {
    return true;
  }
  return false;
}

/**
 * Free-talk explanation turns (§0): meaning, rule, why, how-to, teach-me.
 * Not bare mostly-Arabic chat (football, day chat stay on V2_CHAT_MODEL).
 * Follow-ups («اكتبلي مثال») count only when priorExplanation is true.
 */
export function isExplanationTurn(
  text: string,
  opts?: ExplanationTurnOpts,
): boolean {
  if (isStandaloneExplanation(text)) return true;
  if (opts?.priorExplanation && isExplainFollowUp(text)) return true;
  return false;
}

/**
 * Walk prior user turns (oldest → newest) with the sticky follow-up rule.
 * Returns whether the last user turn in `messages` was an explanation.
 */
export function priorTurnWasExplanation(
  messages: ReadonlyArray<{ role: string; text: string }>,
): boolean {
  let prior = false;
  for (const m of messages) {
    if (m.role !== 'user') continue;
    prior = isExplanationTurn(m.text, { priorExplanation: prior });
  }
  return prior;
}

/**
 * Detect teaching / lesson-start turns.
 * Free mode should prefer `isExplanationTurn` for the teach SKU.
 * Custom mode still uses this for broader mostly-Arabic routing when needed.
 */
export function isTeachTurn(input: TeachTurnInput): boolean {
  const learner = input.learnerText.trim();
  if (!learner) return false;

  const folded = normalizeAr(learner);
  if (isMostlyArabicScript(learner) || isMostlyArabicScript(folded)) {
    return true;
  }
  if (isPortugueseTeachRequest(learner)) return true;
  return false;
}

/** @deprecated Prefer isTeachTurn — kept for call sites that only have text. */
export function isTeachRequest(text: string): boolean {
  return isTeachTurn({ learnerText: text });
}
