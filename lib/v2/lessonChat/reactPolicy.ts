/**
 * Reaction bubble policy (23 §5.1).
 * Correct: ~1 in 3. Miss: always. Day questions: every 3–4.
 */

export function shouldShowReactOk(correctIndex: number): boolean {
  // Deterministic: show on indices 0, 3, 6… ≈ one in three.
  return correctIndex % 3 === 0;
}

export function shouldShowReactMiss(_missIndex: number): boolean {
  return true;
}

/** After answering question number `answeredCount` (1-based), show a light progress bubble. */
export function shouldShowDayQuestionProgress(answeredCount: number): boolean {
  return answeredCount > 0 && answeredCount % 4 === 0;
}
