/**
 * Deck / daily study session queue rules (25-review-layers §3, 21 §6.2.1).
 * Pure — no DB, no React, no platform APIs.
 */

export type RelearnPlan = {
  /** Insert after this many remaining cards (again). */
  againAfter: number;
  againMax: number;
  hardAtEnd: boolean;
};

/** Layer A while intensive (`20` §2.3b): «صعب» ≤2; «متوسط» once at end. */
export const DEFAULT_RELEARN: RelearnPlan = {
  againAfter: 5,
  againMax: 2,
  hardAtEnd: true,
};

/**
 * Deck study / layer B / C / «ذاكر» (25 §3):
 * «سهل»·«متوسط»·«عارفها» leave; «صعب» comes back once. Max 3 shows.
 */
export const DECK_SESSION_RELEARN: RelearnPlan = {
  againAfter: 5,
  againMax: 1,
  hardAtEnd: false,
};

/** Layer A while intensive — alias of DEFAULT_RELEARN. */
export const WORK_INTENSIVE_RELEARN: RelearnPlan = DEFAULT_RELEARN;

/** Early review: one pass, no wrong-answer requeue. */
export const EARLY_REVIEW_RELEARN: RelearnPlan = {
  againAfter: 5,
  againMax: 0,
  hardAtEnd: false,
};

export const MAX_SHOWS_PER_CARD = 3;

export type DeckSessionCardKind = 'due' | 'new';

export type AdvanceDeckSessionResult = {
  remaining: string[];
  againCounts: Map<string, number>;
  showCounts: Map<string, number>;
  done: boolean;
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
    if (remaining[remaining.length - 1] !== opts.item_id) {
      remaining = [...remaining, opts.item_id];
    }
  }
  return { remaining, againCounts };
}

/**
 * After a failed rating save: put only that card at the end of the *current*
 * remaining queue. Never restore an older queue snapshot (25 §3).
 */
export function requeueFailedSaveCard(
  remaining: string[],
  item_id: string,
): string[] {
  if (remaining.includes(item_id)) return remaining;
  return [...remaining, item_id];
}

/**
 * Advance the in-session queue after a rating.
 * Queue is never grown with new ids — only requeues of the rated card.
 */
export function advanceDeckSessionQueue(opts: {
  queue: string[];
  item_id: string;
  rating: 'again' | 'hard' | 'easy' | 'know';
  againCounts: Map<string, number>;
  showCounts?: Map<string, number>;
  plan?: RelearnPlan;
  maxShows?: number;
}): AdvanceDeckSessionResult {
  const plan = opts.plan ?? DECK_SESSION_RELEARN;
  const maxShows = opts.maxShows ?? MAX_SHOWS_PER_CARD;
  const showCounts = new Map(opts.showCounts ?? []);
  const shown = (showCounts.get(opts.item_id) ?? 0) + 1;
  showCounts.set(opts.item_id, shown);

  const rest = opts.queue.slice(1);
  let remaining = rest;
  let againCounts = new Map(opts.againCounts);

  const allowRequeue = shown < maxShows;
  if (allowRequeue && (opts.rating === 'again' || opts.rating === 'hard')) {
    const applied = applyInSessionRelearn({
      remaining: rest,
      item_id: opts.item_id,
      rating: opts.rating,
      againCounts,
      plan,
    });
    remaining = applied.remaining;
    againCounts = applied.againCounts;
  } else if (opts.rating === 'again') {
    const n = (againCounts.get(opts.item_id) ?? 0) + 1;
    againCounts.set(opts.item_id, n);
  }

  return {
    remaining,
    againCounts,
    showCounts,
    done: remaining.length === 0,
  };
}

/** Simulate a full right-answer pass (for tests). */
export function runAllCorrectSession(queue: string[]): {
  shown: string[];
  done: boolean;
} {
  let remaining = [...queue];
  const shown: string[] = [];
  let againCounts = new Map<string, number>();
  let showCounts = new Map<string, number>();
  while (remaining.length > 0) {
    const id = remaining[0]!;
    shown.push(id);
    const next = advanceDeckSessionQueue({
      queue: remaining,
      item_id: id,
      rating: 'easy',
      againCounts,
      showCounts,
    });
    remaining = next.remaining;
    againCounts = next.againCounts;
    showCounts = next.showCounts;
  }
  return { shown, done: true };
}

export function summarizeSessionCards(
  cards: Array<{ item_id: string; kind: DeckSessionCardKind }>,
): { newCount: number; reviewCount: number } {
  let newCount = 0;
  let reviewCount = 0;
  for (const c of cards) {
    if (c.kind === 'new') newCount += 1;
    else reviewCount += 1;
  }
  return { newCount, reviewCount };
}

/** Idle reopen copy when nothing due / unlearned today. */
export function deckSessionIdleLine(nextReviewLabel = 'بكرة'): string {
  return `مفيش حاجة تتذاكر دلوقتي · المراجعة الجاية ${nextReviewLabel}`;
}

export function deckSessionSummaryTitle(deckTitleAr: string): string {
  const t = deckTitleAr.trim() || 'الديك';
  return `خلصت «${t}» النهارده`;
}

export function deckSessionNextReviewLine(nextReviewLabel = 'بكرة'): string {
  return `المراجعة الجاية: ${nextReviewLabel}`;
}

export function dailyReviewSessionDoneLine(): string {
  return 'خلصت مراجعة النهارده 🔥';
}

/**
 * Learned + not due yet (early review pool).
 * Unlearned and currently-due cards are excluded.
 */
export function pickEarlyReviewIds(opts: {
  item_ids: string[];
  stateById: Map<
    string,
    {
      dueAt?: string | null;
      lastCardReviewLocalDate?: string | null;
      mastered?: boolean;
      hasProgress?: boolean;
    }
  >;
  local_date: string;
  now: Date;
}): string[] {
  const out: string[] = [];
  for (const id of opts.item_ids) {
    const st = opts.stateById.get(id);
    if (!st) continue;
    if (st.mastered) continue;
    if (st.lastCardReviewLocalDate === opts.local_date) continue;
    const hasProgress =
      st.hasProgress === true ||
      (st.dueAt != null && st.dueAt !== '') ||
      (st.lastCardReviewLocalDate != null &&
        st.lastCardReviewLocalDate !== '');
    if (!hasProgress) continue;
    if (!st.dueAt) continue;
    if (new Date(st.dueAt) <= opts.now) continue;
    out.push(id);
  }
  return out;
}

/**
 * Daily / curriculum: empty remaining playable queue means the session is done.
 */
export function isDailyReviewQueueDone(opts: {
  remainingUnrated: number;
  totalPlayable: number;
}): boolean {
  if (opts.totalPlayable <= 0) return false;
  return opts.remainingUnrated === 0;
}
