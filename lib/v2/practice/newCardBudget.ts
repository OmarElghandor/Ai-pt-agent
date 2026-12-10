/**
 * One shared new-card budget for the whole app (21 §4 / U1).
 * Pure helpers — persistence lives on the caller (user practice ledger).
 */

export type PracticePace = 'light' | 'normal' | 'intense';

export type NewCardSource =
  | 'learner_picked'
  | 'lesson'
  | 'intensive'
  | 'levels_path';

/** Automatic sources share the shrunk budget; learner_picked is never blocked. */
export const AUTOMATIC_NEW_SOURCES: ReadonlyArray<NewCardSource> = [
  'lesson',
  'intensive',
  'levels_path',
];

/** Defaults from 21-daily-review §3 (wins over older 21-vocab-levels 5/8/12). */
const DEFAULTS: Record<PracticePace, number> = {
  light: 5,
  normal: 10,
  intense: 20,
};

const ENV_KEYS: Record<PracticePace, string> = {
  light: 'NEW_PER_DAY_LIGHT',
  normal: 'NEW_PER_DAY_NORMAL',
  intense: 'NEW_PER_DAY_INTENSE',
};

export function normalizePracticePace(raw: unknown): PracticePace {
  if (raw === 'light' || raw === 'normal' || raw === 'intense') return raw;
  return 'normal';
}

/** Base new cards/day from pace + env (21 §4.1). */
export function baseNewPerDay(
  pace: PracticePace = 'normal',
  env: NodeJS.ProcessEnv = process.env,
): number {
  const key = ENV_KEYS[pace];
  const raw = env[key]?.trim();
  if (raw) {
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) return Math.floor(n);
  }
  return DEFAULTS[pace];
}

/**
 * Shrink automatic budget when due load is high (21 §4.3).
 * normalDue = 7-day average due, floored at 20.
 */
export function shrinkNewBudget(opts: {
  base: number;
  dueToday: number;
  normalDue: number;
}): number {
  const base = Math.max(0, Math.floor(opts.base));
  const dueToday = Math.max(0, opts.dueToday);
  const normalDue = Math.max(20, opts.normalDue);
  if (dueToday > 2 * normalDue) return 0;
  if (dueToday > 1.5 * normalDue) return Math.floor(base / 2);
  return base;
}

/** Calm line after 3+ days away (21 §4.4) — no counts. */
export const RETURN_AFTER_BREAK_LINE =
  'رجعت 👋 هنراجع اللي فات على كام يوم';

/** Backlog counts as cleared when due load is back under 1.5× normal (21 §4.4). */
export function backlogClearedFromDue(opts: {
  daysAway: number;
  dueToday: number;
  normalDue: number;
}): boolean {
  if (opts.daysAway < 3) return true;
  const normalDue = Math.max(20, opts.normalDue);
  return opts.dueToday <= 1.5 * normalDue;
}

/** After 3+ days away: no automatic new until backlog cleared (21 §4.4). */
export function automaticNewAllowedAfterBreak(opts: {
  daysAway: number;
  backlogCleared: boolean;
}): boolean {
  if (opts.daysAway < 3) return true;
  return opts.backlogCleared;
}

/** Spread overdue backlog over ≤3 days (21 §4.4). Day 0 = first day back. */
export function backlogDueCapForDay(opts: {
  totalBacklog: number;
  spreadDayIndex: number;
  maxDays?: number;
}): number {
  const total = Math.max(0, Math.floor(opts.totalBacklog));
  if (total === 0) return 0;
  const maxDays = Math.min(3, Math.max(1, opts.maxDays ?? 3));
  const day = Math.max(0, Math.min(maxDays - 1, opts.spreadDayIndex));
  const perDay = Math.ceil(total / maxDays);
  const remaining = total - perDay * day;
  return Math.max(0, Math.min(perDay, remaining));
}

export function estimateNormalDue(recentDailyDueCounts: number[]): number {
  const slice = recentDailyDueCounts.slice(-7);
  if (!slice.length) return 20;
  const sum = slice.reduce((a, b) => a + b, 0);
  return Math.max(20, Math.floor(sum / slice.length));
}

export type DailyNewLedger = {
  local_date: string;
  used_automatic: number;
  used_learner_picked: number;
  by_source: Partial<Record<NewCardSource, number>>;
};

export function emptyDailyNewLedger(local_date: string): DailyNewLedger {
  return {
    local_date,
    used_automatic: 0,
    used_learner_picked: 0,
    by_source: {},
  };
}

/**
 * Remaining slots for a source given today's ledger and effective automatic cap.
 * Learner-picked is uncapped by shrink (21 §4.3 / §6.3).
 */
export function remainingNewSlots(
  ledger: DailyNewLedger,
  effectiveAutomaticCap: number,
  source: NewCardSource,
): number {
  if (source === 'learner_picked') {
    // Soft cost only — never zero out by shrink. Cap is soft: use a high ceiling
    // so sessions can continue; UI shows the cost line past the base pace.
    return Number.POSITIVE_INFINITY;
  }
  const used = Math.max(0, ledger.used_automatic);
  return Math.max(0, Math.floor(effectiveAutomaticCap) - used);
}

/** Apply introductions to a ledger (pure). */
export function recordNewCards(
  ledger: DailyNewLedger,
  source: NewCardSource,
  count: number,
): DailyNewLedger {
  const n = Math.max(0, Math.floor(count));
  if (n === 0) return ledger;
  const by_source = { ...ledger.by_source };
  by_source[source] = (by_source[source] ?? 0) + n;
  if (source === 'learner_picked') {
    return {
      ...ledger,
      used_learner_picked: ledger.used_learner_picked + n,
      by_source,
    };
  }
  return {
    ...ledger,
    used_automatic: ledger.used_automatic + n,
    by_source,
  };
}

/**
 * Allocate automatic new slots across sources in priority order (21 §4.2).
 * Returns how many each source may take today (sum ≤ effectiveCap).
 */
export function allocateAutomaticNewSlots(opts: {
  effectiveCap: number;
  requested: Partial<Record<NewCardSource, number>>;
}): Record<NewCardSource, number> {
  let left = Math.max(0, Math.floor(opts.effectiveCap));
  const out: Record<NewCardSource, number> = {
    learner_picked: 0,
    lesson: 0,
    intensive: 0,
    levels_path: 0,
  };
  for (const source of AUTOMATIC_NEW_SOURCES) {
    const want = Math.max(0, Math.floor(opts.requested[source] ?? 0));
    const take = Math.min(want, left);
    out[source] = take;
    left -= take;
  }
  return out;
}

/** Settings line minutes estimate (never show raw card counts). */
export function paceLineMinutes(pace: PracticePace): number {
  if (pace === 'light') return 15;
  if (pace === 'intense') return 60;
  return 30;
}
