/**
 * Shared priority score (17 §6): weight × learner need.
 * One function for cards + review + work-deck sessions — do not fork.
 */

export type LearnerNeedInput = {
  stage?: number | null;
  consecutiveCorrect?: number | null;
  dueAt?: string | null;
  now?: Date;
  /** Last explicit card rating, if known. */
  lastRating?: 'again' | 'hard' | 'easy' | 'know' | null;
};

/**
 * Learner need multiplier from item state (never stored on the item).
 * Higher for lower stage, overdue, recent miss/hard; lower after a streak of correct.
 */
export function learnerNeed(input: LearnerNeedInput): number {
  const now = input.now ?? new Date();
  let need = 1;

  const stage = Math.min(4, Math.max(1, Number(input.stage ?? 1)));
  need += Math.max(0, 4 - stage) * 0.25;

  const streak = Math.max(0, Number(input.consecutiveCorrect ?? 0));
  if (streak === 0) need += 0.35;
  else need -= Math.min(0.5, streak * 0.05);

  if (input.dueAt) {
    const due = new Date(input.dueAt).getTime();
    if (Number.isFinite(due)) {
      const overdueDays = Math.max(0, (now.getTime() - due) / 86_400_000);
      need += Math.min(2, overdueDays * 0.1);
    }
  }

  if (input.lastRating === 'again') need += 0.6;
  else if (input.lastRating === 'hard') need += 0.35;

  return Math.max(0.1, Math.round(need * 1000) / 1000);
}

/** priority score = item weight × learner need */
export function priorityScore(weight: number, need: number): number {
  const w = Number.isFinite(weight) ? Math.max(0, weight) : 0;
  const n = Number.isFinite(need) ? Math.max(0.1, need) : 0.1;
  return Math.round(w * n * 1000) / 1000;
}
