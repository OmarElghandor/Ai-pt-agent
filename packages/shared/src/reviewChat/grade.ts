import { correctOptionIndex, optionsFromQuestion } from './options';
import type { FeedbackVerdict, ReviewQuestion, ReviewStepDisplay } from './types';

function normalizeAnswer(raw: string): string {
  return raw
    .normalize('NFC')
    .toLowerCase()
    .trim()
    .replace(/[?!.,;:…]+$/g, '')
    .replace(/^[¿¡]+/g, '')
    .replace(/\s+/g, ' ');
}

function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');
}

function normalizeForCompare(raw: string): string {
  return stripAccents(normalizeAnswer(raw));
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const rows = b.length + 1;
  const cols = a.length + 1;
  const prev = new Array<number>(cols);
  const cur = new Array<number>(cols);
  for (let j = 0; j < cols; j++) prev[j] = j;
  for (let i = 1; i < rows; i++) {
    cur[0] = i;
    for (let j = 1; j < cols; j++) {
      const cost = a[j - 1] === b[i - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
    }
    for (let j = 0; j < cols; j++) prev[j] = cur[j]!;
  }
  return prev[a.length]!;
}

function spellingTolerance(expectedLen: number): number {
  return expectedLen >= 8 ? 2 : 1;
}

function contentWord(tl: string): string {
  return normalizeAnswer(tl).replace(
    /^(o|a|os|as|à|ao|um|uma|uns|umas|na|no)\s+/i,
    '',
  );
}

function contentWordForCompare(tl: string): string {
  return normalizeForCompare(contentWord(tl));
}

function pickCanonical(accepted: string[]): string {
  for (const a of accepted) {
    if (!a) continue;
    if (stripAccents(a) !== a) return a;
  }
  return accepted[0] ?? '';
}

type MatchResult =
  | { kind: 'exact' }
  | { kind: 'accent' }
  | { kind: 'spelling' }
  | { kind: 'miss' };

function matchAnswer(answer: string, accepted: string[]): MatchResult {
  if (!accepted.length) return { kind: 'miss' };

  const norm = normalizeAnswer(answer);
  const stripped = normalizeForCompare(answer);
  const canonical = pickCanonical(accepted);
  const canonNorm = normalizeAnswer(canonical);
  const canonStripped = normalizeForCompare(canonical);

  let matchedAccepted = false;
  for (const a of accepted) {
    if (normalizeAnswer(a) === norm) {
      matchedAccepted = true;
      break;
    }
  }

  if (matchedAccepted) {
    if (canonical && canonStripped === stripped && canonNorm !== norm) {
      return { kind: 'accent' };
    }
    return { kind: 'exact' };
  }

  for (const a of accepted) {
    if (normalizeForCompare(a) === stripped) return { kind: 'accent' };
  }

  const answerWord = contentWordForCompare(answer);
  if (answerWord.length >= 2) {
    for (const a of accepted) {
      const expectedWord = contentWordForCompare(a);
      if (expectedWord.length < 2) continue;
      const dist = levenshtein(answerWord, expectedWord);
      if (dist > 0 && dist <= spellingTolerance(expectedWord.length)) {
        return { kind: 'spelling' };
      }
    }
  }

  return { kind: 'miss' };
}

function gradeAcceptedOpen(
  text: string,
  accepted: string[],
): { correct: boolean; accent_only: boolean; canonical: string } {
  const canonical = pickCanonical(accepted);
  if (!accepted.length) {
    return { correct: false, accent_only: false, canonical: '' };
  }
  const m = matchAnswer(text, accepted);
  if (m.kind === 'exact') {
    return { correct: true, accent_only: false, canonical };
  }
  if (m.kind === 'accent') {
    return { correct: true, accent_only: true, canonical };
  }
  return { correct: false, accent_only: false, canonical };
}

export function gradeClosed(
  q: ReviewQuestion,
  optionIndex: number,
): {
  correct: boolean;
  verdict: FeedbackVerdict;
  display: ReviewStepDisplay;
  learnerText: string;
} {
  const answer = correctOptionIndex(q);
  const correct = optionIndex === answer;
  const opts = optionsFromQuestion(q);
  const learnerText = opts[optionIndex]?.label ?? '';
  const correct_tl = Array.isArray(q.accepted)
    ? q.accepted[0]
    : opts[answer]?.label;
  return {
    correct,
    verdict: correct ? 'correct' : 'wrong',
    learnerText,
    display: {
      verdict: correct ? 'correct' : 'wrong',
      learner_text: learnerText,
      correct_tl,
      meaning_eg: opts[answer]?.ar ? opts[answer]?.label : undefined,
      grammar_note: !correct ? q.grammar_note : undefined,
      why_eg: !correct && q.grammar_note ? q.grammar_note.rule_eg : undefined,
      logged_weak: !correct,
    },
  };
}

export function gradeOpenLocal(
  q: ReviewQuestion,
  text: string,
): { correct: boolean; verdict: FeedbackVerdict; display: ReviewStepDisplay } {
  const accepted = Array.isArray(q.accepted) ? q.accepted.map(String) : [];
  const graded = gradeAcceptedOpen(text, accepted);
  const model = graded.canonical || accepted[0] || '';
  const nm = Array.isArray(q.near_miss) ? q.near_miss[0] : undefined;
  if (graded.correct && graded.accent_only) {
    return {
      correct: true,
      verdict: 'accent_ok',
      display: {
        verdict: 'accent_ok',
        learner_text: text,
        correct_tl: model,
        corrected_tl: model,
        why_eg: 'الفرق في التشكيل بس',
        logged_weak: false,
      },
    };
  }
  if (graded.correct) {
    return {
      correct: true,
      verdict: 'correct',
      display: {
        verdict: 'correct',
        learner_text: text,
        correct_tl: model,
      },
    };
  }
  if (nm && normalizeForCompare(nm.tl) === normalizeForCompare(text)) {
    return {
      correct: false,
      verdict: 'near_miss',
      display: {
        verdict: 'near_miss',
        learner_text: text,
        corrected_tl: model,
        why_eg: nm.feedback_eg,
        logged_weak: true,
      },
    };
  }
  return {
    correct: false,
    verdict: 'wrong',
    display: {
      verdict: 'wrong',
      learner_text: text,
      correct_tl: model,
      logged_weak: true,
    },
  };
}

export function gradeTiles(
  q: ReviewQuestion,
  tileOrder: number[],
): { ok: boolean; text: string; display: ReviewStepDisplay } {
  const answerOrder = Array.isArray(q.answer) ? (q.answer as number[]) : [];
  const ok =
    tileOrder.length === answerOrder.length &&
    tileOrder.every((v, i) => v === answerOrder[i]);
  const tiles = Array.isArray(q.tiles) ? q.tiles : [];
  const text = tileOrder
    .map((i) => tiles[i])
    .filter(Boolean)
    .join(' ');
  return {
    ok,
    text,
    display: {
      verdict: ok ? 'correct' : 'wrong',
      learner_text: text,
      correct_tl: q.accepted?.[0],
      logged_weak: !ok,
    },
  };
}
