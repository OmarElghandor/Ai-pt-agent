import type { LearnerGenderLabel } from '../genderAddress';
import { isMostlyArabicScript } from '../teachRequest';
import { normalizeAr } from '@/lib/v2/convo/sideChannel/normalizeAr';
import {
  scoreAnswer,
  typedAccentOnlyMatch,
  type ScoreAnswerOpts,
  type ScoreLlmFn,
  type ScoreLlmOutput,
  type ScoreRequest,
} from '@/lib/v2/answers/score';
import { callScoreLlm } from '@/lib/v2/answers/score/llm';
import { acceptedStringsForGender, preferredAcceptedTl } from './accepted';
import {
  diffWordsForHighlight,
  exactMatchAccepted,
  meaningNearMatchAccepted,
  normalizeExactLessonAnswer,
  normalizeLessonAnswer,
  stripLeadingPlaceSubject,
} from './match';
import type {
  ChatLessonJudgeResult,
  ChatLessonState,
  ChatLessonTask,
  ChatOffTaskReason,
} from './types';

const ARABIC_LETTER_RE =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;
const LATIN_LETTER_RE = /[A-Za-zÀ-ÖØ-öø-ÿ]/g;

/** Live score budget; timeout → unclear / off_task. */
export const JUDGE_TIMEOUT_MS = 6000;

const POLITE_EXTRA_RE =
  /\b(por\s+favor|please|obrigad[oa]|se\s+faz\s+favor)\b/gi;

/**
 * Accept polite extras («por favor») when the accepted answer appears as a
 * contiguous phrase and leftover tokens are only polite fluff.
 */
function matchAcceptedWithExtras(
  learnerText: string,
  accepted: string[],
): { corrected_tl: string; exact: boolean } | null {
  const ln = normalizeLessonAnswer(learnerText);
  const lnExact = normalizeExactLessonAnswer(learnerText);
  if (!ln) return null;
  for (const a of accepted) {
    const an = normalizeLessonAnswer(a);
    const ae = normalizeExactLessonAnswer(a);
    if (!an || an.length < 3) continue;
    if (!ln.includes(an)) continue;
    const leftover = ln
      .replace(an, ' ')
      .replace(POLITE_EXTRA_RE, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    // Reject when leftover content words remain (e.g. «uma» in «Uma café…»)
    if (leftover.length > 0) continue;
    if (ae && lnExact.includes(ae)) {
      return { corrected_tl: a, exact: true };
    }
    return { corrected_tl: a, exact: false };
  }
  return null;
}

function closestAccepted(learnerText: string, accepted: string[]): string {
  const ln = normalizeLessonAnswer(learnerText);
  let best = accepted[0]!;
  let bestDist = Infinity;
  for (const a of accepted) {
    const an = normalizeLessonAnswer(a);
    let d = Math.abs(an.length - ln.length);
    if (an === ln) return a;
    if (an.includes(ln) || ln.includes(an)) d = Math.min(d, 1);
    if (d < bestDist) {
      bestDist = d;
      best = a;
    }
  }
  return best;
}

function isMostlyLatinScript(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  const ar = (t.match(ARABIC_LETTER_RE) ?? []).length;
  const la = (t.match(LATIN_LETTER_RE) ?? []).length;
  return la > 0 && la > ar;
}

function looksLikeKeyboardGibberish(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (/^(.)\1{4,}$/u.test(t)) return true;
  if (/^[a-z]{3,14}$/i.test(t)) {
    const vowels = (t.match(/[aeiouáàâãéêíóôõú]/gi) ?? []).length;
    if (vowels === 0) return true;
  }
  return false;
}

/** All accepted strings + item.tl from the whole block. */
function lessonVocabNorms(lesson: ChatLessonState): string[] {
  const out: string[] = [];
  for (const item of lesson.plan.items) {
    const n = normalizeLessonAnswer(item.tl);
    if (n) out.push(n);
  }
  for (const task of lesson.plan.tasks) {
    for (const a of acceptedStringsForGender(task.accepted_tl, null)) {
      const n = normalizeLessonAnswer(a);
      if (n) out.push(n);
    }
  }
  return out;
}

function overlapsLessonVocab(
  learnerText: string,
  lesson: ChatLessonState,
): boolean {
  const ln = normalizeLessonAnswer(learnerText);
  if (!ln) return false;
  for (const v of lessonVocabNorms(lesson)) {
    if (!v) continue;
    if (ln === v || ln.includes(v) || v.includes(ln)) return true;
    for (const tok of v.split(/\s+/)) {
      if (tok.length >= 3 && ln.includes(tok)) return true;
    }
  }
  return false;
}

function matchesOtherTaskAccepted(
  learnerText: string,
  lesson: ChatLessonState,
  currentTask: ChatLessonTask,
  learnerGender?: LearnerGenderLabel | null,
): boolean {
  for (const task of lesson.plan.tasks) {
    if (task === currentTask) continue;
    const accepted = acceptedStringsForGender(task.accepted_tl, learnerGender);
    const placeNouns = lesson.plan.items.map((i) => i.tl);
    if (
      exactMatchAccepted(learnerText, accepted) ||
      meaningNearMatchAccepted(learnerText, accepted, { placeNouns })
    ) {
      return true;
    }
  }
  return false;
}

function looksLikeOutsideChat(text: string): boolean {
  const raw = text.trim();
  if (!raw) return false;
  if (
    /futebol|benfica|sporting|gosto\s+muito|estou\s+cansad|tens\s+sono/i.test(
      raw,
    )
  ) {
    return true;
  }
  const folded = normalizeAr(raw);
  if (
    /ماتش|كوره|بنفيكا|سبورتنج|اتفرجت|بتشجع|بتشجعي|الجو|انام|منين|النهارده|عايز انام|عايزه انام/.test(
      folded,
    )
  ) {
    return true;
  }
  if (
    /^(انتي|انت)\s+(منين|بتشجع|بتشجعي|عايزه|عايز)/u.test(folded) ||
    /^(عامل|عامله|ازيك|ازيكو)/u.test(folded)
  ) {
    return true;
  }
  return false;
}

function looksLikeLessonQuestion(text: string): boolean {
  const folded = normalizeAr(text.trim());
  if (!folded) return false;
  if (/^(ليه|يعني|ايه\s+معني|ايه\s+الفرق|ايه\s+دي)/u.test(folded)) return true;
  if (
    /\?|؟/.test(text) &&
    /ايه|ليه|يعني|ازاي/.test(folded) &&
    !looksLikeOutsideChat(text)
  ) {
    if (/ازاي\s+(اقول|نقول|يقول)/u.test(folded)) return false;
    return true;
  }
  return false;
}

function looksLikeArabicTaskAttempt(
  text: string,
  lesson: ChatLessonState,
): boolean {
  if (!isMostlyArabicScript(text)) return false;
  if (looksLikeLessonQuestion(text) || looksLikeOutsideChat(text)) return false;
  const folded = normalizeAr(text);
  for (const item of lesson.plan.items) {
    const m = normalizeAr(item.eg || '');
    if (m && m.length >= 2 && folded.includes(m)) return true;
  }
  if (/^(لف|روح|امشي|قول|قولي)\b/u.test(folded)) return true;
  if (/يمين|شمال|قدام|ورا|قريب|بعيد/.test(folded)) return true;
  return false;
}

function genderScore(g?: LearnerGenderLabel | null): 'm' | 'f' | null {
  if (g === 'female') return 'f';
  if (g === 'male') return 'm';
  return null;
}

/**
 * Offline-friendly score LLM: meaning-near → small_word / accent;
 * clear wrong PT → meaning_wrong; else live model.
 */
function buildLessonScoreLlm(opts: {
  lesson: ChatLessonState;
  task: ChatLessonTask;
  learnerText: string;
  learnerGender?: LearnerGenderLabel | null;
  accepted: string[];
  placeNouns: string[];
}): ScoreLlmFn {
  return async (req: ScoreRequest): Promise<ScoreLlmOutput> => {
    const near = meaningNearMatchAccepted(opts.learnerText, opts.accepted, {
      placeNouns: opts.placeNouns,
    });
    if (near) {
      const accent =
        typedAccentOnlyMatch(opts.learnerText, opts.accepted) ||
        (normalizeLessonAnswer(opts.learnerText) ===
          normalizeLessonAnswer(near) &&
          normalizeExactLessonAnswer(opts.learnerText) !==
            normalizeExactLessonAnswer(near));
      return {
        errors: accent
          ? [{ type: 'accent_spelling', words: [opts.learnerText] }]
          : [{ type: 'small_word', words: [opts.learnerText] }],
        corrected_tl: near,
        feedback_eg: accent
          ? 'قريبة — ضبط النبرة بس'
          : 'قريبة — غيّر الكلمة الصغيرة دي',
      };
    }

    if (
      isMostlyLatinScript(opts.learnerText) &&
      (overlapsLessonVocab(opts.learnerText, opts.lesson) ||
        matchesOtherTaskAccepted(
          opts.learnerText,
          opts.lesson,
          opts.task,
          opts.learnerGender,
        ))
    ) {
      return {
        errors: [{ type: 'meaning_wrong', words: [opts.learnerText] }],
        corrected_tl: closestAccepted(opts.learnerText, opts.accepted),
        feedback_eg: 'المعنى مش مظبوط — جرّب تاني',
      };
    }

    return callScoreLlm(req);
  };
}

function mapScoreToJudge(
  scored: Awaited<ReturnType<typeof scoreAnswer>>,
  opts: {
    accepted: string[];
    learnerText: string;
    learnerGender?: LearnerGenderLabel | null;
    task: ChatLessonTask;
    judge_ms: number;
    source: ChatLessonJudgeResult['source'];
  },
): ChatLessonJudgeResult {
  if (scored.not_attempt || scored.band === 'unclear') {
    const reason: ChatOffTaskReason = isMostlyArabicScript(opts.learnerText)
      ? 'arabic_answer'
      : 'gibberish';
    return {
      verdict: 'off_task',
      source: opts.source,
      note: scored.feedback_eg ? 'score_unclear' : 'score_fail',
      off_task_reason: reason,
      feedback_eg: scored.feedback_eg ?? null,
      judge_ms: opts.judge_ms,
    };
  }

  if (scored.band === 'correct') {
    return {
      verdict: 'correct',
      source: opts.source,
      corrected_tl:
        scored.corrected_tl ??
        preferredAcceptedTl(opts.task.accepted_tl, opts.learnerGender) ??
        opts.accepted[0],
      score: scored.score,
      feedback_eg: scored.feedback_eg ?? null,
      judge_ms: opts.judge_ms,
    };
  }

  if (scored.band === 'correct_fixed') {
    return {
      verdict: 'correct_fixed',
      source: opts.source,
      corrected_tl:
        scored.corrected_tl ??
        closestAccepted(opts.learnerText, opts.accepted),
      score: scored.score,
      feedback_eg: scored.feedback_eg ?? null,
      judge_ms: opts.judge_ms,
    };
  }

  // wrong → wrong_meaning path (hint → 2 tries → gave_answer)
  return {
    verdict: 'wrong_meaning',
    source: opts.source,
    corrected_tl: scored.corrected_tl ?? null,
    score: scored.score,
    feedback_eg: scored.feedback_eg ?? null,
    note: scored.errors[0]?.type ?? 'wrong',
    judge_ms: opts.judge_ms,
  };
}

let scoreAnswerFn = scoreAnswer;

/** Test inject for the shared scorer. */
export function setJudgeScoreFn(
  fn: typeof scoreAnswer | null,
): void {
  scoreAnswerFn = fn ?? scoreAnswer;
}

export async function judgeLessonAnswer(opts: {
  lesson: ChatLessonState;
  task: ChatLessonTask;
  learnerText: string;
  learnerGender?: LearnerGenderLabel | null;
  /** spoken after STT; typed for keyboard. Default typed. */
  input_mode?: 'spoken' | 'typed';
  /** Inject scoreAnswer opts (tests). */
  scoreOpts?: ScoreAnswerOpts;
}): Promise<ChatLessonJudgeResult> {
  const started = Date.now();
  const accepted = acceptedStringsForGender(
    opts.task.accepted_tl,
    opts.learnerGender,
  );
  if (!accepted.length) {
    return {
      verdict: 'off_task',
      source: 'code',
      note: 'no_gender_answers',
      off_task_reason: 'gibberish',
      judge_ms: 0,
    };
  }

  const text = opts.learnerText.trim();
  if (!text) {
    return {
      verdict: 'off_task',
      source: 'code',
      note: 'empty',
      off_task_reason: 'gibberish',
      judge_ms: 0,
    };
  }
  if (looksLikeKeyboardGibberish(text)) {
    return {
      verdict: 'off_task',
      source: 'code',
      note: 'gibberish',
      off_task_reason: 'gibberish',
      judge_ms: 0,
    };
  }
  if (looksLikeOutsideChat(text)) {
    return {
      verdict: 'chat',
      source: 'code',
      note: 'outside_chat',
      judge_ms: 0,
    };
  }
  if (looksLikeLessonQuestion(text)) {
    return {
      verdict: 'off_task',
      source: 'code',
      note: 'lesson_question',
      off_task_reason: 'question',
      judge_ms: 0,
    };
  }
  if (looksLikeArabicTaskAttempt(text, opts.lesson)) {
    return {
      verdict: 'off_task',
      source: 'code',
      note: 'arabic_answer',
      off_task_reason: 'arabic_answer',
      judge_ms: 0,
    };
  }

  const placeNouns = opts.lesson.plan.items.map((i) => i.tl);
  const input_mode = opts.input_mode ?? 'typed';
  const nearOpts = { placeNouns };

  // Fast exact / polite extras (no model)
  const exact = exactMatchAccepted(text, accepted);
  if (exact) {
    return {
      verdict: 'correct',
      source: 'code',
      corrected_tl: exact,
      score: 100,
      judge_ms: 0,
    };
  }
  const strippedExact = exactMatchAccepted(
    stripLeadingPlaceSubject(text, placeNouns),
    accepted,
  );
  if (strippedExact) {
    return {
      verdict: 'correct',
      source: 'code',
      corrected_tl: strippedExact,
      note: 'subject_stripped',
      score: 100,
      judge_ms: 0,
    };
  }
  const withExtras = matchAcceptedWithExtras(text, accepted);
  if (withExtras?.exact) {
    return {
      verdict: 'correct',
      source: 'code',
      corrected_tl: withExtras.corrected_tl,
      note: 'accepted_with_extras',
      score: 100,
      judge_ms: 0,
    };
  }

  // Other-task exact/near → wrong_meaning without a model call.
  // (General vocab overlap goes through the scorer so agreement fixes still pass.)
  const nearEarly = meaningNearMatchAccepted(text, accepted, nearOpts);
  if (
    !nearEarly &&
    isMostlyLatinScript(text) &&
    matchesOtherTaskAccepted(
      text,
      opts.lesson,
      opts.task,
      opts.learnerGender,
    )
  ) {
    return {
      verdict: 'wrong_meaning',
      source: 'code',
      note: 'other_task',
      judge_ms: 0,
    };
  }

  // Antonym / lesson-vocab PT that is clearly not a near form of this task
  if (
    !nearEarly &&
    isMostlyLatinScript(text) &&
    overlapsLessonVocab(text, opts.lesson)
  ) {
    // Still allow the scorer for answers that share tokens but may be ≥80 fixes
    // (e.g. «Queria uma café»). Only short antonym replies skip the model.
    const toks = normalizeLessonAnswer(text).split(/\s+/).filter(Boolean);
    if (toks.length <= 3) {
      return {
        verdict: 'wrong_meaning',
        source: 'code',
        note: 'pt_attempt',
        judge_ms: 0,
      };
    }
  }

  const llm =
    opts.scoreOpts?.llm ??
    buildLessonScoreLlm({
      lesson: opts.lesson,
      task: opts.task,
      learnerText: text,
      learnerGender: opts.learnerGender,
      accepted,
      placeNouns,
    });

  const scored = await scoreAnswerFn(
    {
      transcript: text,
      target: {
        accepted,
        task_eg: opts.task.eg,
        tested_item_ids: opts.task.item_indexes?.map(String),
      },
      input_mode,
      gender: genderScore(opts.learnerGender),
    },
    { ...opts.scoreOpts, llm },
  );

  const judge_ms = Date.now() - started;
  const source: ChatLessonJudgeResult['source'] = scored.called_model
    ? 'judge'
    : 'code';

  // Remap outside-chat if scorer somehow ran
  if (looksLikeOutsideChat(text)) {
    return {
      verdict: 'chat',
      source: 'code',
      note: 'remap_chat',
      judge_ms,
    };
  }

  return mapScoreToJudge(scored, {
    accepted,
    learnerText: text,
    learnerGender: opts.learnerGender,
    task: opts.task,
    judge_ms,
    source,
  });
}

export { diffWordsForHighlight };
