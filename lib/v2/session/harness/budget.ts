export function budgetUsd(raw = process.env.V2_SESSION_TEST_BUDGET_USD): number {
  const n = Number(raw?.trim() || '5');
  if (!Number.isFinite(n) || n <= 0) return 5;
  return n;
}

export function overBudget(spent: number, budget: number): boolean {
  return spent > budget;
}
