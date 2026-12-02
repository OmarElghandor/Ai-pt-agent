import { generateText } from 'ai';
import { z } from 'zod';
import { extractJson } from '@/lib/generation/claudeClient';
import { getV2ChatModel } from '@/lib/model';
import { normalizeAr } from '@/lib/v2/convo/sideChannel/normalizeAr';
import type { LearnerGenderLabel } from '../genderAddress';
import { isMostlyArabicScript } from '../teachRequest';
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
  ChatLessonVerdict,
  ChatOffTaskReason,
} from './types';

const ARABIC_LETTER_RE =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;
const LATIN_LETTER_RE = /[A-Za-zÀ-ÖØ-öø-ÿ]/g;

const VerdictSchema = z.object({
  verdict: z.enum([
    'correct',
    'correct_form',
    'wrong_meaning',
    'off_task',
    'quit',
    'new_lesson',
    'chat',
  ]),
  corrected_tl: z.string().optional(),
  off_task_reason: z
    .enum(['question', 'continue', 'gibberish', 'arabic_answer'])
    .optional(),
});

/** Live judge budget; timeout → off_task. */
export const JUDGE_TIMEOUT_MS = 6000;

const JUDGE_SYSTEM = `You judge one learner reply against a Portuguese mini-lesson task.
Return ONLY JSON: { "verdict": "...", "corrected_tl": "...", "off_task_reason": "..." }
verdict must be one of:
- correct — matches an accepted answer (form + meaning OK; tiny case differences ok)
- correct_form — same meaning as an accepted answer but form/accents/spelling wrong. MUST set corrected_tl to exactly one of the accepted answers (closest to what they said).
- wrong_meaning — tried the task in Portuguese but wrong direction/place/word. Any Portuguese that uses lesson words (direita, esquerda, vira, frente, longe, perto, …) and is not correct/correct_form is wrong_meaning — NEVER off_task, NEVER gibberish.
- off_task — ABOUT THE LESSON, not an answer. When off_task, ALSO set off_task_reason to exactly one of:
  - question — asked about the lesson («ليه à مش a؟», «يعني إيه vira؟»)
  - continue — continue word («نكمل», «يلا», «تمام»)
  - gibberish — nonsense / keyboard smash only (e.g. «sdfgh»). Never for real Portuguese or real Arabic sentences.
  - arabic_answer — tried to answer the task in Arabic (e.g. «لف يمين في أول شارع»), not a question
- chat — OUTSIDE the lesson entirely: life, football, where you're from, weather, sleep, who you support, small talk. Not about the Portuguese task. Prefer chat over off_task for these.
- quit — clear stop ONLY («خلاص», «كفاية», «مش عايز أكمل», «عايز أدردش بس»). Never quit for «نكمل» / «يلا» / «تمام»
- new_lesson — a new teach request (إزاي أقول…, عايز أتعلم…, علّميني…)
Pick exactly one verdict. Prefer new_lesson for teach requests. Prefer chat when unrelated to the task. For correct_form, corrected_tl is required and must be copied from the accepted list.`;

/**
 * Accept polite extras («por favor») when the accepted answer appears as a
 * contiguous phrase inside the learner text.
 */
function matchAcceptedWithExtras(
  learnerText: string,
  accepted: string[],
): { verdict: 'correct' | 'correct_form'; corrected_tl: string } | null {
  const ln = normalizeLessonAnswer(learnerText);
  const lnExact = normalizeExactLessonAnswer(learnerText);
  if (!ln) return null;
  for (const a of accepted) {
    const an = normalizeLessonAnswer(a);
    const ae = normalizeExactLessonAnswer(a);
    if (!an || an.length < 3) continue;
    if (!ln.includes(an)) continue;
    // Require the accepted phrase to be a clear substring (not a tiny fragment)
    if (ae && lnExact.includes(ae)) {
      return { verdict: 'correct', corrected_tl: a };
    }
    return { verdict: 'correct_form', corrected_tl: a };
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

function clampCorrected(
  corrected: string | undefined,
  accepted: string[],
  learnerText: string,
): string {
  const hit = accepted.find(
    (a) => normalizeLessonAnswer(a) === normalizeLessonAnswer(corrected ?? ''),
  );
  if (hit) return hit;
  const exact = accepted.find((a) => a.trim() === (corrected ?? '').trim());
  if (exact) return exact;
  return closestAccepted(learnerText, accepted);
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
  // Latin smash with no vowels / no spaces (sdfgh, asdf)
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
    // token overlap on contentful chunks ≥ 3 chars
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
  // Personal small-talk questions (not lesson grammar)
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
  if (/\?|؟/.test(text) && /ايه|ليه|يعني|ازاي/.test(folded) && !looksLikeOutsideChat(text)) {
    // «إزاي أقول…» is new_lesson (handled in route); remaining why/what → question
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
  // Meaning words from items
  for (const item of lesson.plan.items) {
    const m = normalizeAr(item.eg || '');
    if (m && m.length >= 2 && folded.includes(m)) return true;
  }
  // Imperative / direction-ish Arabic answers
  if (/^(لف|روح|امشي|قول|قولي)\b/u.test(folded)) return true;
  if (/يمين|شمال|قدام|ورا|قريب|بعيد/.test(folded)) return true;
  return false;
}

function codeOverride(opts: {
  lesson: ChatLessonState;
  task: ChatLessonTask;
  learnerText: string;
  learnerGender?: LearnerGenderLabel | null;
}): ChatLessonJudgeResult | null {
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
  if (
    isMostlyLatinScript(text) &&
    (overlapsLessonVocab(text, opts.lesson) ||
      matchesOtherTaskAccepted(
        text,
        opts.lesson,
        opts.task,
        opts.learnerGender,
      ))
  ) {
    return {
      verdict: 'wrong_meaning',
      source: 'code',
      note: 'pt_attempt',
      judge_ms: 0,
    };
  }
  return null;
}

/** Remap clearly wrong LLM labels. */
function postFilter(
  result: ChatLessonJudgeResult,
  opts: {
    lesson: ChatLessonState;
    task: ChatLessonTask;
    learnerText: string;
    learnerGender?: LearnerGenderLabel | null;
  },
): ChatLessonJudgeResult {
  const text = opts.learnerText.trim();
  if (looksLikeOutsideChat(text) && result.verdict !== 'chat') {
    return { ...result, verdict: 'chat', source: 'code', note: 'remap_chat' };
  }
  if (
    result.verdict === 'off_task' &&
    isMostlyLatinScript(text) &&
    (overlapsLessonVocab(text, opts.lesson) ||
      matchesOtherTaskAccepted(
        text,
        opts.lesson,
        opts.task,
        opts.learnerGender,
      ))
  ) {
    return {
      ...result,
      verdict: 'wrong_meaning',
      source: 'code',
      note: 'remap_pt_attempt',
      off_task_reason: undefined,
    };
  }
  if (
    result.verdict === 'off_task' &&
    looksLikeArabicTaskAttempt(text, opts.lesson) &&
    result.off_task_reason !== 'arabic_answer'
  ) {
    return {
      ...result,
      off_task_reason: 'arabic_answer',
      note: 'remap_arabic_answer',
    };
  }
  if (
    result.verdict === 'off_task' &&
    looksLikeLessonQuestion(text) &&
    result.off_task_reason !== 'question'
  ) {
    return {
      ...result,
      off_task_reason: 'question',
      note: 'remap_question',
    };
  }
  return result;
}

export async function judgeLessonAnswer(opts: {
  lesson: ChatLessonState;
  task: ChatLessonTask;
  learnerText: string;
  learnerGender?: LearnerGenderLabel | null;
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

  const placeNouns = opts.lesson.plan.items.map((i) => i.tl);
  const nearOpts = { placeNouns };

  const exact = exactMatchAccepted(opts.learnerText, accepted);
  if (exact) {
    return {
      verdict: 'correct',
      source: 'code',
      corrected_tl: exact,
      judge_ms: 0,
    };
  }

  // Also exact after stripping leading place subject («A farmácia está…»).
  const strippedExact = exactMatchAccepted(
    stripLeadingPlaceSubject(opts.learnerText, placeNouns),
    accepted,
  );
  if (strippedExact) {
    return {
      verdict: 'correct',
      source: 'code',
      corrected_tl: strippedExact,
      note: 'subject_stripped',
      judge_ms: 0,
    };
  }

  // Polite extras («por favor») before near-match so they stay `correct`.
  const withExtras = matchAcceptedWithExtras(opts.learnerText, accepted);
  if (withExtras) {
    return {
      verdict: withExtras.verdict,
      source: 'code',
      corrected_tl: withExtras.corrected_tl,
      note: 'accepted_with_extras',
      judge_ms: 0,
    };
  }

  const near = meaningNearMatchAccepted(
    opts.learnerText,
    accepted,
    nearOpts,
  );
  if (near) {
    return {
      verdict: 'correct_form',
      source: 'code',
      corrected_tl: near,
      note: 'meaning_near',
      judge_ms: 0,
    };
  }

  const override = codeOverride(opts);
  if (override) return override;

  const model = getV2ChatModel();
  const prompt = [
    `Task (Egyptian): ${opts.task.eg}`,
    `Accepted answers: ${JSON.stringify(accepted)}`,
    `Plan items: ${JSON.stringify(opts.lesson.plan.items.map((i) => i.tl))}`,
    `Learner said: ${opts.learnerText.trim()}`,
  ].join('\n');

  try {
    const result = await Promise.race([
      generateText({
        model,
        system: JUDGE_SYSTEM,
        prompt,
        maxOutputTokens: 120,
        temperature: 0,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('timeout')), JUDGE_TIMEOUT_MS),
      ),
    ]);
    const judge_ms = Date.now() - started;
    const json = extractJson(result.text);
    const parsed = VerdictSchema.safeParse(json);
    if (!parsed.success) {
      return postFilter(
        {
          verdict: 'off_task',
          source: 'judge',
          note: 'bad_json',
          off_task_reason: 'gibberish',
          judge_ms,
        },
        opts,
      );
    }
    const verdict = parsed.data.verdict as ChatLessonVerdict;
    let out: ChatLessonJudgeResult;
    if (verdict === 'correct_form') {
      const corrected_tl = clampCorrected(
        parsed.data.corrected_tl,
        accepted,
        opts.learnerText,
      );
      out = { verdict, source: 'judge', corrected_tl, judge_ms };
    } else if (verdict === 'correct') {
      out = {
        verdict: 'correct',
        source: 'judge',
        corrected_tl:
          exactMatchAccepted(opts.learnerText, accepted) ??
          preferredAcceptedTl(opts.task.accepted_tl, opts.learnerGender) ??
          accepted[0],
        judge_ms,
      };
    } else if (verdict === 'off_task') {
      const reason: ChatOffTaskReason =
        parsed.data.off_task_reason ?? 'question';
      out = { verdict, source: 'judge', off_task_reason: reason, judge_ms };
    } else {
      out = { verdict, source: 'judge', judge_ms };
    }
    return postFilter(out, opts);
  } catch (err) {
    const isTimeout = err instanceof Error && err.message === 'timeout';
    return postFilter(
      {
        verdict: 'off_task',
        source: isTimeout ? 'timeout' : 'judge',
        note: isTimeout
          ? 'timeout'
          : err instanceof Error
            ? err.message.slice(0, 120)
            : 'error',
        off_task_reason: 'gibberish',
        judge_ms: Date.now() - started,
      },
      opts,
    );
  }
}

export { diffWordsForHighlight };
