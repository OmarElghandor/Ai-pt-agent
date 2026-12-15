/**
 * Single progress counter for every screen (24-srs-counts-audit §2.1).
 * Pure — no DB. masteryLevel / levels.said|heard are never used here.
 */

export type ItemTarget = 'produce' | 'understand';

/** Minimal fields needed from item state (full ItemState or lean docs). */
export type ItemProgressInput = {
  stage?: number | null;
  stage_at?: string | null;
  card?: {
    dueAt?: string | Date | null;
    interval?: number | null;
  } | null;
} | null | undefined;

export type ItemProgress = {
  seen: boolean;
  studied: boolean;
  recalled: boolean;
  learned: boolean;
  due: boolean;
};

const LEARNED_HOLD_DAYS = 21;

export function localDateDiffDays(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.floor((b - a) / 86_400_000);
}

export function itemProgress(
  state: ItemProgressInput,
  target: ItemTarget,
  today: string,
  now: Date = new Date(),
): ItemProgress {
  if (!state) {
    return {
      seen: false,
      studied: false,
      recalled: false,
      learned: false,
      due: false,
    };
  }

  const stage = ([1, 2, 3, 4].includes(Number(state.stage))
    ? Number(state.stage)
    : 1) as number;
  const stageAt = state.stage_at ?? null;

  const seen = stage >= 1;
  const studied = stage >= 2;
  const recalled = stage >= 3;

  let learned = false;
  if (target === 'understand') {
    if (stage >= 2 && stageAt) {
      learned = localDateDiffDays(stageAt, today) >= LEARNED_HOLD_DAYS;
    }
  } else {
    learned = stage >= 4;
  }

  const dueAt = state.card?.dueAt ?? null;
  const dueMs = dueAt != null ? new Date(dueAt).getTime() : NaN;
  const due = !learned && Number.isFinite(dueMs) && dueMs <= now.getTime();

  return { seen, studied, recalled, learned, due };
}

/** Aggregate studied / learned (mastered) over a set of item ids. */
export function countItemProgress(
  itemIds: string[],
  stateById: Map<string, ItemProgressInput>,
  targetById: Map<string, ItemTarget> | Record<string, ItemTarget>,
  today: string,
  now?: Date,
): { total: number; studied: number; mastered: number; learned: number } {
  const targetMap =
    targetById instanceof Map
      ? targetById
      : new Map(Object.entries(targetById) as [string, ItemTarget][]);

  let studied = 0;
  let learned = 0;
  for (const id of itemIds) {
    const target = targetMap.get(id) ?? 'produce';
    const p = itemProgress(stateById.get(id), target, today, now);
    if (p.studied) studied += 1;
    if (p.learned) learned += 1;
  }
  if (learned > studied) learned = studied;
  return {
    total: itemIds.length,
    studied,
    mastered: learned,
    learned,
  };
}
