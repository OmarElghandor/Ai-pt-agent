/**
 * Three review layers (25-review-layers): pure helpers for queue isolation.
 */

import { toArDigits } from '@/lib/v2/formatAr';
import { approxSessionMinutes } from '@/lib/v2/practice/dailyReviewSession';
import { deckNewCardsPerDay } from './session';

/** Default layer-A new limit (same as WORK_DECK_NEW_PER_DAY). */
export function workDeckNewPerDay(): number {
  return deckNewCardsPerDay();
}

export type WorkLayerQueueState = {
  dueAt?: string | Date | null;
  lastCardReviewLocalDate?: string | null;
  masteryLevel?: string | null;
  knowCheckDueAt?: string | Date | null;
  /** No state doc → unseen new. */
  hasState?: boolean;
};

/**
 * While work deck is intensive, these item ids belong to layer A only
 * (even if they also sit in a levels deck).
 */
export function excludeWorkIdsFromLayerB(
  ids: string[],
  workItemIds: ReadonlySet<string>,
  intensiveActive: boolean,
): string[] {
  if (!intensiveActive || workItemIds.size === 0) return ids;
  return ids.filter((id) => !workItemIds.has(id));
}

/** Layer A own new-card cap — never the study-level budget. */
export function workLayerNewCap(
  alreadyNewToday: number,
  perDay: number = workDeckNewPerDay(),
): number {
  return Math.max(0, Math.floor(perDay) - Math.max(0, Math.floor(alreadyNewToday)));
}

/**
 * Count layer A session queue: due (not rated today) + up to newCap unseen.
 */
export function countWorkLayerQueue(opts: {
  item_ids: string[];
  stateById: Map<string, WorkLayerQueueState>;
  local_date: string;
  now: Date;
  alreadyNewToday: number;
  newPerDay?: number;
}): { due: string[]; neu: string[]; count: number } {
  const due: string[] = [];
  const unseen: string[] = [];
  for (const id of opts.item_ids) {
    const st = opts.stateById.get(id);
    if (!st || st.hasState === false) {
      unseen.push(id);
      continue;
    }
    if (st.lastCardReviewLocalDate === opts.local_date) continue;
    if (st.masteryLevel === 'mastered' && !st.knowCheckDueAt) continue;
    const dueAt = st.dueAt ? new Date(st.dueAt) : null;
    if (!dueAt || dueAt <= opts.now) {
      due.push(id);
    }
  }
  const cap = workLayerNewCap(opts.alreadyNewToday, opts.newPerDay);
  const neu = unseen.slice(0, cap);
  return { due, neu, count: due.length + neu.length };
}

export type WorkHomeRow = {
  status: 'done' | 'ready';
  count: number;
  minutes: number;
  label: string;
  href: string;
  deck_ref: string;
};

export function buildWorkHomeRow(opts: {
  count: number;
  deck_ref: string;
  href?: string;
}): WorkHomeRow {
  const minutes = approxSessionMinutes(opts.count);
  const done = opts.count <= 0;
  return {
    status: done ? 'done' : 'ready',
    count: opts.count,
    minutes,
    label: done
      ? 'كلام الشغل ✓'
      : `كلام الشغل · ${toArDigits(opts.count)} كارت · ~${toArDigits(minutes)} دقايق`,
    href:
      opts.href ??
      `/cards/review?deck=${encodeURIComponent(opts.deck_ref)}&mode=study`,
    deck_ref: opts.deck_ref,
  };
}
