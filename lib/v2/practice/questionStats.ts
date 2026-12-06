/**
 * Per-question stats + auto-flag (16 §9.3 + 22 §6).
 * Flag when ≥20 first tries and under 30% correct,
 * or when average score is under 50 after 20 first tries.
 */

export const AUTO_FLAG_MIN_FIRST_TRIES = 20;
export const AUTO_FLAG_MAX_CORRECT_RATIO = 0.3;
export const AUTO_FLAG_MAX_AVG_SCORE = 50;

export type QuestionAnswerRow = {
  question_id: string;
  first_try: boolean;
  verdict: string;
  time_ms?: number | null;
  /** Shared scorer number (22) — optional. */
  score?: number | null;
  /** Scorer error types on this attempt. */
  score_errors?: Array<{ type?: string } | string> | null;
  /** Serialized wrong answer key (option id, typed text, etc.). */
  answer_key?: string | null;
};

export type QuestionStats = {
  question_id: string;
  attempts: number;
  first_try_total: number;
  first_try_correct: number;
  avg_time_ms: number;
  avg_score: number | null;
  wrong_answers: Record<string, number>;
  error_types: Record<string, number>;
  /** Most common wrong answer key, if any. */
  most_common_wrong: string | null;
  /** Most common scorer error type, if any. */
  most_common_error_type: string | null;
  should_auto_flag: boolean;
};

export function answerKeyFromPayload(answer: unknown): string | null {
  if (answer == null) return null;
  if (typeof answer === 'string') return answer.slice(0, 120);
  if (typeof answer === 'number' || typeof answer === 'boolean') {
    return String(answer);
  }
  if (typeof answer === 'object') {
    const o = answer as Record<string, unknown>;
    if (typeof o.option_id === 'string') return o.option_id;
    if (typeof o.choice_id === 'string') return o.choice_id;
    if (typeof o.text === 'string') return o.text.slice(0, 120);
    if (typeof o.typed === 'string') return o.typed.slice(0, 120);
    if (typeof o.rating === 'string' || typeof o.rating === 'number') {
      return `rating:${o.rating}`;
    }
    if (Array.isArray(o.tiles)) return `tiles:${o.tiles.join(',')}`;
    try {
      return JSON.stringify(answer).slice(0, 120);
    } catch {
      return null;
    }
  }
  return null;
}

/** Pass verdicts for first-try correct counts (22: correct_fixed counts). */
export function isPassVerdict(verdict: string): boolean {
  return (
    verdict === 'correct' ||
    verdict === 'correct_fixed' ||
    verdict === 'near_miss'
  );
}

export function shouldAutoFlagQuestion(stats: {
  first_try_total: number;
  first_try_correct: number;
  avg_score?: number | null;
}): boolean {
  if (stats.first_try_total < AUTO_FLAG_MIN_FIRST_TRIES) return false;
  const ratio = stats.first_try_correct / stats.first_try_total;
  if (ratio < AUTO_FLAG_MAX_CORRECT_RATIO) return true;
  if (
    typeof stats.avg_score === 'number' &&
    Number.isFinite(stats.avg_score) &&
    stats.avg_score < AUTO_FLAG_MAX_AVG_SCORE
  ) {
    return true;
  }
  return false;
}

function mostCommonKey(hist: Record<string, number>): string | null {
  let best: string | null = null;
  let mostN = 0;
  for (const [k, n] of Object.entries(hist)) {
    if (n > mostN) {
      mostN = n;
      best = k;
    }
  }
  return best;
}

/** Aggregate one question's answers into stats (pure). */
export function computeQuestionStats(
  questionId: string,
  rows: QuestionAnswerRow[],
): QuestionStats {
  let attempts = 0;
  let first_try_total = 0;
  let first_try_correct = 0;
  let timeSum = 0;
  let timeN = 0;
  let scoreSum = 0;
  let scoreN = 0;
  const wrong_answers: Record<string, number> = {};
  const error_types: Record<string, number> = {};

  for (const row of rows) {
    if (row.question_id !== questionId) continue;
    attempts += 1;
    const ms = typeof row.time_ms === 'number' && row.time_ms > 0 ? row.time_ms : 0;
    if (ms > 0) {
      timeSum += ms;
      timeN += 1;
    }
    if (row.first_try) {
      first_try_total += 1;
      if (isPassVerdict(row.verdict)) first_try_correct += 1;
      if (typeof row.score === 'number' && Number.isFinite(row.score)) {
        scoreSum += row.score;
        scoreN += 1;
      }
    }
    if (row.verdict === 'wrong' || row.verdict === 'near_miss') {
      const key = row.answer_key?.trim() || '(empty)';
      wrong_answers[key] = (wrong_answers[key] ?? 0) + 1;
    }
    if (row.verdict === 'correct_fixed' || row.verdict === 'wrong') {
      for (const e of row.score_errors ?? []) {
        const t = typeof e === 'string' ? e : e?.type;
        if (!t) continue;
        error_types[t] = (error_types[t] ?? 0) + 1;
      }
    }
  }

  const avg_score = scoreN > 0 ? Math.round(scoreSum / scoreN) : null;
  const stats: QuestionStats = {
    question_id: questionId,
    attempts,
    first_try_total,
    first_try_correct,
    avg_time_ms: timeN > 0 ? Math.round(timeSum / timeN) : 0,
    avg_score,
    wrong_answers,
    error_types,
    most_common_wrong: mostCommonKey(wrong_answers),
    most_common_error_type: mostCommonKey(error_types),
    should_auto_flag: false,
  };
  stats.should_auto_flag = shouldAutoFlagQuestion(stats);
  return stats;
}

/** Aggregate many questions at once. */
export function computeAllQuestionStats(
  rows: QuestionAnswerRow[],
): Map<string, QuestionStats> {
  const byQ = new Map<string, QuestionAnswerRow[]>();
  for (const row of rows) {
    if (!row.question_id) continue;
    const list = byQ.get(row.question_id) ?? [];
    list.push(row);
    byQ.set(row.question_id, list);
  }
  const out = new Map<string, QuestionStats>();
  for (const [qid, list] of byQ) {
    out.set(qid, computeQuestionStats(qid, list));
  }
  return out;
}

/** Global median time_ms per type from answer rows (for §2.2 defaults). */
export function globalMedianTimeByType(
  rows: Array<{ type?: string | null; time_ms?: number | null }>,
  minSamples = 30,
): Record<string, number> {
  const byType = new Map<string, number[]>();
  for (const row of rows) {
    if (!row.type) continue;
    const ms = typeof row.time_ms === 'number' && row.time_ms > 0 ? row.time_ms : 0;
    if (ms <= 0) continue;
    const list = byType.get(row.type) ?? [];
    list.push(ms);
    byType.set(row.type, list);
  }
  const out: Record<string, number> = {};
  for (const [type, samples] of byType) {
    if (samples.length < minSamples) continue;
    const sorted = [...samples].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    out[type] =
      sorted.length % 2 === 0
        ? Math.round((sorted[mid - 1]! + sorted[mid]!) / 2)
        : sorted[mid]!;
  }
  return out;
}
