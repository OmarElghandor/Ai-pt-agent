/**
 * Intensive SRS ladder for work decks (20 §2.3b).
 * Steps are config — default 1·2·3·5·8·12 until intensive_until.
 */

import type { CardRating, CardSrs, ItemState } from './types';
import { EASY_LADDER, nextEasyInterval, tryGraduate } from './srs';

export const DEFAULT_INTENSIVE_STEPS = [1, 2, 3, 5, 8, 12] as const;

export function intensiveStepsFromEnv(): number[] {
  const raw = process.env.WORK_DECK_INTENSIVE_STEPS?.trim();
  if (raw) {
    const parts = raw.split(/[,:\s]+/).map((s) => Number(s)).filter((n) => n > 0);
    if (parts.length >= 2) return parts;
  }
  return [...DEFAULT_INTENSIVE_STEPS];
}

export type IntensiveDeckInfo = {
  ladder: 'intensive';
  intensive_until: Date;
  steps?: number[];
};

export function isIntensiveActive(
  info: { ladder?: string | null; intensive_until?: Date | string | null } | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!info || info.ladder !== 'intensive' || !info.intensive_until) return false;
  const until = new Date(info.intensive_until);
  return Number.isFinite(until.getTime()) && until >= now;
}

function addDaysIso(from: Date, days: number): string {
  const d = new Date(from.getTime());
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

/** Index of current step (nearest ≤ interval), or -1 if below first. */
export function intensiveStepIndex(interval: number, steps: number[]): number {
  let idx = -1;
  for (let i = 0; i < steps.length; i += 1) {
    if (interval >= steps[i]!) idx = i;
  }
  return idx;
}

export function nextIntensiveInterval(
  current: number,
  rating: Exclude<CardRating, 'know'> | 'know',
  steps: number[] = intensiveStepsFromEnv(),
): number {
  const max = steps[steps.length - 1] ?? 12;
  if (rating === 'again') {
    return steps[0] ?? 1; // miss → step 1 (not zero)
  }
  if (rating === 'hard') {
    const idx = intensiveStepIndex(current, steps);
    if (idx <= 0) return steps[0] ?? 1;
    return steps[idx - 1]!;
  }
  // easy: skip one step; know: skip two
  const skip = rating === 'know' ? 2 : 1;
  const idx = intensiveStepIndex(current, steps);
  const nextIdx = Math.min(steps.length - 1, Math.max(0, idx) + skip);
  // If below first step, start at 0 then skip
  const from = idx < 0 ? -1 : idx;
  const target = Math.min(steps.length - 1, from + skip);
  return Math.min(max, steps[Math.max(0, target)] ?? max);
}

/**
 * Apply a card rating under the intensive ladder. No graduation while active.
 */
export function applyIntensiveCardRating(
  card: CardSrs,
  rating: CardRating,
  now: Date = new Date(),
  steps: number[] = intensiveStepsFromEnv(),
): CardSrs {
  if (rating === 'again') {
    const interval = nextIntensiveInterval(card.interval, 'again', steps);
    return {
      ...card,
      interval,
      dueAt: addDaysIso(now, interval),
      consecutiveCorrect: 0,
      masteryLevel: 'learning',
      knowCheckDueAt: null,
      face: 'recognize',
    };
  }
  if (rating === 'hard') {
    const interval = nextIntensiveInterval(card.interval, 'hard', steps);
    return {
      ...card,
      interval,
      dueAt: addDaysIso(now, interval),
      consecutiveCorrect: 0,
      masteryLevel: 'learning',
    };
  }
  if (rating === 'know') {
    const interval = nextIntensiveInterval(card.interval, 'know', steps);
    return {
      ...card,
      interval,
      dueAt: addDaysIso(now, interval),
      consecutiveCorrect: card.consecutiveCorrect + 1,
      masteryLevel: 'learning',
    };
  }
  // easy
  const interval = nextIntensiveInterval(card.interval, 'easy', steps);
  const consecutiveCorrect = card.consecutiveCorrect + 1;
  let face = card.face;
  if (consecutiveCorrect >= 2 && face === 'recognize') face = 'listen';
  else if (consecutiveCorrect >= 4 && face === 'listen') face = 'produce';
  return {
    ...card,
    interval,
    dueAt: addDaysIso(now, interval),
    consecutiveCorrect,
    face,
    masteryLevel: 'learning',
  };
}

/**
 * Map intensive interval onto the normal ladder after intensive_until.
 * 12 → 14 (nearest normal step).
 */
export function mapIntensiveToNormalInterval(
  interval: number,
  normalSteps: readonly number[] = EASY_LADDER,
): number {
  if (interval <= 0) return normalSteps[0] ?? 1;
  for (const step of normalSteps) {
    if (interval <= step) return step;
  }
  return nextEasyInterval(interval);
}

/**
 * After intensive ends: snap interval to normal ladder; allow graduation.
 */
export function graduateAfterIntensive(
  state: ItemState,
  now: Date = new Date(),
): ItemState {
  const interval = mapIntensiveToNormalInterval(state.card.interval);
  const next: ItemState = {
    ...state,
    card: {
      ...state.card,
      interval,
      dueAt: state.card.dueAt
        ? state.card.dueAt
        : addDaysIso(now, interval),
      masteryLevel: 'learning',
    },
  };
  return tryGraduate(next);
}

/** In-session relearn: again → after ~5 cards, ≤2×; hard → once at end. */
export type RelearnPlan = {
  /** Insert after this many remaining cards (again). */
  againAfter: number;
  againMax: number;
  hardAtEnd: boolean;
};

export const DEFAULT_RELEARN: RelearnPlan = {
  againAfter: 5,
  againMax: 2,
  hardAtEnd: true,
};

/** Deck study (21 §6.2.1): wrong once → come back once; wrong again → leave. */
export const DECK_SESSION_RELEARN: RelearnPlan = {
  againAfter: 5,
  againMax: 1,
  hardAtEnd: true,
};

/**
 * Pure helper: given remaining queue + rating, return the next queue.
 */
export function applyInSessionRelearn(opts: {
  remaining: string[];
  item_id: string;
  rating: 'again' | 'hard' | 'easy' | 'know';
  againCounts: Map<string, number>;
  plan?: RelearnPlan;
}): { remaining: string[]; againCounts: Map<string, number> } {
  const plan = opts.plan ?? DEFAULT_RELEARN;
  const againCounts = new Map(opts.againCounts);
  let remaining = [...opts.remaining];

  if (opts.rating === 'again') {
    const n = (againCounts.get(opts.item_id) ?? 0) + 1;
    againCounts.set(opts.item_id, n);
    if (n <= plan.againMax) {
      const at = Math.min(plan.againAfter, remaining.length);
      remaining = [
        ...remaining.slice(0, at),
        opts.item_id,
        ...remaining.slice(at),
      ];
    }
  } else if (opts.rating === 'hard' && plan.hardAtEnd) {
    // Once at end — only if not already queued at end
    if (remaining[remaining.length - 1] !== opts.item_id) {
      remaining = [...remaining, opts.item_id];
    }
  }
  return { remaining, againCounts };
}
