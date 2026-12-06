/**
 * Pure ranking helpers for work/official deck sessions (20 T3).
 */

import { learnerNeed, priorityScore } from '@/lib/v2/weights/priorityScore';
import { CUSTOM_ONLY_WEIGHT } from '@/lib/v2/weights/lookup';

export const WORK_DECK_DUE_CAP_DEFAULT = 40;

export function workDeckDueCap(intensive = false): number {
  if (intensive) {
    const raw = process.env.WORK_DECK_DUE_CAP_INTENSIVE?.trim();
    if (raw) {
      const n = Number(raw);
      if (Number.isFinite(n) && n > 0) return Math.floor(n);
    }
    return 60;
  }
  const raw = process.env.WORK_DECK_DUE_CAP?.trim();
  if (raw) {
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) return Math.floor(n);
  }
  return WORK_DECK_DUE_CAP_DEFAULT;
}

export type RankableCardState = {
  stage?: number | null;
  consecutiveCorrect?: number | null;
  dueAt?: string | null;
  lastCardReviewLocalDate?: string | null;
  weight?: number | null;
  target?: 'produce' | 'understand' | null;
};

/** Skip items already rated today anywhere (20 §2.4). */
export function wasRatedToday(
  state: RankableCardState | undefined,
  local_date: string,
): boolean {
  return state?.lastCardReviewLocalDate === local_date;
}

export function scoreForCard(
  state: RankableCardState | undefined,
  now: Date,
  weightFallback = CUSTOM_ONLY_WEIGHT,
): number {
  const weight =
    state?.weight != null && Number.isFinite(state.weight)
      ? Number(state.weight)
      : weightFallback;
  const need = learnerNeed({
    stage: state?.stage,
    consecutiveCorrect: state?.consecutiveCorrect,
    dueAt: state?.dueAt,
    now,
  });
  return priorityScore(weight, need);
}

/**
 * Sort ids by priority score (highest first). Stable on ties via id.
 */
export function sortIdsByPriorityScore(
  ids: string[],
  stateById: Map<string, RankableCardState>,
  now: Date,
): string[] {
  return [...ids].sort((a, b) => {
    const sa = scoreForCard(stateById.get(a), now);
    const sb = scoreForCard(stateById.get(b), now);
    if (sb !== sa) return sb - sa;
    return a.localeCompare(b);
  });
}

/**
 * Drop lowest scores first when due exceeds the cap (17 §7.3 / 20 §2.3).
 */
export function capDueByScore(
  dueIds: string[],
  stateById: Map<string, RankableCardState>,
  now: Date,
  cap: number,
): string[] {
  if (dueIds.length <= cap) {
    return sortIdsByPriorityScore(dueIds, stateById, now);
  }
  const ranked = sortIdsByPriorityScore(dueIds, stateById, now);
  return ranked.slice(0, cap);
}

/**
 * Build ordered session queue: due (capped, scored) then new (scored, capped by newSlots).
 * Filters out items rated today.
 */
export function buildRankedSessionQueue(opts: {
  item_ids: string[];
  stateById: Map<string, RankableCardState & { mastered?: boolean }>;
  /** Optional weights for unseen items (not yet in item state). */
  weightById?: Map<string, number>;
  local_date: string;
  now: Date;
  alreadyNewToday: number;
  newCap: number;
  dueCap: number;
}): { due: string[]; neu: string[]; ordered: string[] } {
  const dueRaw: string[] = [];
  const unseen: string[] = [];

  for (const id of opts.item_ids) {
    const st = opts.stateById.get(id);
    if (wasRatedToday(st, opts.local_date)) continue;
    if (!st) {
      unseen.push(id);
      continue;
    }
    if (st.mastered) continue;
    if (st.dueAt && new Date(st.dueAt) <= opts.now) dueRaw.push(id);
    else if (!st.dueAt) dueRaw.push(id);
  }

  const scoreMap = new Map<string, RankableCardState>();
  for (const id of opts.item_ids) {
    const st = opts.stateById.get(id);
    const w = opts.weightById?.get(id);
    scoreMap.set(id, {
      ...(st ?? {}),
      weight: st?.weight ?? w ?? CUSTOM_ONLY_WEIGHT,
    });
  }

  const due = capDueByScore(dueRaw, scoreMap, opts.now, opts.dueCap);
  const newSlots = Math.max(0, opts.newCap - opts.alreadyNewToday);
  const neu = sortIdsByPriorityScore(unseen, scoreMap, opts.now).slice(
    0,
    newSlots,
  );
  const ordered = [...due, ...neu.filter((id) => !due.includes(id))];
  return { due, neu, ordered };
}

/** understand items never get Arabic → Portuguese (17 §7.5). */
export function allowArabicToPortuguese(
  target: 'produce' | 'understand' | null | undefined,
): boolean {
  return target !== 'understand';
}
