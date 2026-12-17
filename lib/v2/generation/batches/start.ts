/**
 * Start a persisted bulk generation batch (24 §3 / §6.1).
 * Always overrides existing days (wipe + new DAG). Returns in under 2s.
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2BatchModel } from '@/lib/v2/mongo/models';
import { enqueueGenerateLesson } from '@/lib/v2/generation/jobs';
import { checkPrepareCostCap } from '@/lib/v2/generation/prepare/costCap';
import { estimateBatch, type BatchEstimate } from './estimate';
import { lintDaysForBatch, type DayLintResult } from './lint';
import { cancelBatch } from './control';

export type StartBatchOpts = {
  days: number[];
  targetLang?: string;
  includeImages?: boolean;
  createdBy?: string;
  /** Skip python lint; use this partition (tests). */
  lintResults?: DayLintResult[];
  /** Skip estimate (tests). */
  estimate?: BatchEstimate;
};

export type StartBatchResult = {
  batch_id: string;
  status: 'running';
  queued_days: number[];
  /** @deprecated always empty — bulk always overrides. */
  joined_days: number[];
  lint_skipped: Array<{ day: number; lint_errors: string[] }>;
  estimate: BatchEstimate;
  capped?: boolean;
  cap_message?: string;
  /** Batches cancelled+deleted because days overlapped. */
  replaced_batch_ids: string[];
};

export class OverlappingBatchError extends Error {
  readonly code = 'overlapping_batch' as const;
  readonly batch_id: string;
  readonly overlapping_days: number[];

  constructor(batchId: string, overlappingDays: number[]) {
    super(
      `فيه دفعة شغالة على الأيام دي: ${overlappingDays.join(', ')} (${batchId})`,
    );
    this.name = 'OverlappingBatchError';
    this.batch_id = batchId;
    this.overlapping_days = overlappingDays;
  }
}

function newBatchId(days: number[]): string {
  const from = Math.min(...days);
  const to = Math.max(...days);
  return `batch-${from}-${to}-${Date.now().toString(36)}`;
}

/**
 * Pure overlap check (tests + findOverlappingBatch).
 */
export function findOverlapInActiveBatches(
  active: Array<{ id: string; days?: number[] | null }>,
  days: number[],
): { batch_id: string; overlapping_days: number[] } | null {
  const daySet = new Set(days);
  for (const b of active) {
    const overlap = (b.days ?? []).filter((d) => daySet.has(d));
    if (overlap.length) {
      return { batch_id: b.id, overlapping_days: overlap };
    }
  }
  return null;
}

/** All running/paused batches that share any of `days`. */
export function findAllOverlapsInActiveBatches(
  active: Array<{ id: string; days?: number[] | null }>,
  days: number[],
): Array<{ batch_id: string; overlapping_days: number[] }> {
  const daySet = new Set(days);
  const out: Array<{ batch_id: string; overlapping_days: number[] }> = [];
  for (const b of active) {
    const overlap = (b.days ?? []).filter((d) => daySet.has(d));
    if (overlap.length) {
      out.push({ batch_id: b.id, overlapping_days: overlap });
    }
  }
  return out;
}

/**
 * Find a running/paused batch that shares any of `days`.
 */
export async function findOverlappingBatch(opts: {
  days: number[];
  targetLang?: string;
}): Promise<{ batch_id: string; overlapping_days: number[] } | null> {
  const all = await findAllOverlappingBatches(opts);
  return all[0] ?? null;
}

/**
 * Find every running/paused batch that shares any of `days`.
 */
export async function findAllOverlappingBatches(opts: {
  days: number[];
  targetLang?: string;
}): Promise<Array<{ batch_id: string; overlapping_days: number[] }>> {
  const target_lang = opts.targetLang ?? 'pt-PT';
  const active = await V2BatchModel()
    .find({
      status: { $in: ['running', 'paused'] },
      target_lang,
    })
    .select({ id: 1, days: 1 })
    .lean();

  return findAllOverlapsInActiveBatches(
    active.map((b) => ({
      id: b.id as string,
      days: (b.days as number[]) ?? [],
    })),
    opts.days,
  );
}

/**
 * Create v2_batches, lint, estimate, enqueue each OK day (override).
 * Does NOT wait for generation.
 */
export async function startBatch(
  opts: StartBatchOpts,
): Promise<StartBatchResult> {
  if (!mongoConfigured()) throw new Error('MongoDB not configured');
  await connectMongo();

  const days = [...new Set(opts.days)]
    .filter((d) => Number.isFinite(d) && d >= 1)
    .sort((a, b) => a - b);
  if (!days.length) throw new Error('no days');

  const target_lang = opts.targetLang ?? 'pt-PT';
  const include_images = opts.includeImages !== false;

  // Regenerate: cancel+delete any overlapping running/paused batches.
  const overlaps = await findAllOverlappingBatches({
    days,
    targetLang: target_lang,
  });
  const replaced_batch_ids: string[] = [];
  for (const o of overlaps) {
    await cancelBatch(o.batch_id);
    replaced_batch_ids.push(o.batch_id);
  }

  const lintResults = opts.lintResults ?? lintDaysForBatch({ days });
  const lint_skipped = lintResults
    .filter((r) => !r.ok)
    .map((r) => ({ day: r.day, lint_errors: r.errors }));
  const lintOkDays = new Set(lintResults.filter((r) => r.ok).map((r) => r.day));

  const estimate =
    opts.estimate ??
    (await estimateBatch({
      days: days.filter((d) => lintOkDays.has(d)),
      targetLang: target_lang,
      includeImages: include_images,
    }));

  const cap = await checkPrepareCostCap();
  if (!cap.ok) {
    const batch_id = newBatchId(days);
    await V2BatchModel().create({
      id: batch_id,
      target_lang,
      days,
      include_images,
      status: 'paused',
      created_by: opts.createdBy,
      cost_usd: 0,
      estimate_usd: estimate.total_usd,
      estimate_images: estimate.images_planned,
      lint_skipped,
      joined_days: [],
      capped: true,
      cap_message: cap.reason ?? 'وقف عند الحد',
    });
    return {
      batch_id,
      status: 'running',
      queued_days: [],
      joined_days: [],
      lint_skipped,
      estimate,
      capped: true,
      cap_message: cap.reason ?? 'وقف عند الحد',
      replaced_batch_ids,
    };
  }

  const batch_id = newBatchId(days);
  const queued_days: number[] = [];

  await V2BatchModel().create({
    id: batch_id,
    target_lang,
    days,
    include_images,
    status: 'running',
    created_by: opts.createdBy,
    cost_usd: 0,
    estimate_usd: estimate.total_usd,
    estimate_images: estimate.images_planned,
    lint_skipped,
    joined_days: [],
  });

  for (const day of days) {
    if (!lintOkDays.has(day)) continue;
    // Always override: enqueueLessonDag wipes prior jobs/stories + draft.
    await enqueueGenerateLesson({
      day,
      targetLang: target_lang,
      batchId: batch_id,
    });
    queued_days.push(day);
  }

  return {
    batch_id,
    status: 'running',
    queued_days,
    joined_days: [],
    lint_skipped,
    estimate,
    replaced_batch_ids,
  };
}
