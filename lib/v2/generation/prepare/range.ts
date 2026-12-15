/**
 * Legacy prepare-range surface — now delegates to v2_batches (24).
 * Kept so older imports/tests compile; no in-memory Map, no 25-minute wait.
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2ItemStateModel } from '@/lib/v2/mongo/models';
import { startBatch } from '@/lib/v2/generation/batches/start';
import {
  getBatchSummary,
  listBatches,
} from '@/lib/v2/generation/batches/summary';
import { pauseBatch } from '@/lib/v2/generation/batches/control';

/** @deprecated Use startBatch. */
export type PrepareRangeProgress = {
  run_id: string;
  status: 'running' | 'stopped' | 'done' | 'capped';
  from: number;
  to: number;
  concurrency: number;
  current: number[];
  done_days: number[];
  needs_review_days: number[];
  failed_days: number[];
  skipped_days: number[];
  cost_usd: number;
  stop_requested: boolean;
  message?: string;
  batch_id?: string;
};

export function getPrepareRangeProgress(
  runId: string,
): PrepareRangeProgress | null {
  // Sync stub — callers should poll GET /api/v2/admin/batches/[id]
  return {
    run_id: runId,
    status: 'running',
    from: 0,
    to: 0,
    concurrency: 4,
    current: [],
    done_days: [],
    needs_review_days: [],
    failed_days: [],
    skipped_days: [],
    cost_usd: 0,
    stop_requested: false,
    batch_id: runId,
    message: 'use GET /api/v2/admin/batches/[id]',
  };
}

export async function requestPrepareRangeStop(runId: string): Promise<boolean> {
  return pauseBatch(runId);
}

export async function listActivePrepareRanges(): Promise<PrepareRangeProgress[]> {
  const batches = await listBatches(10);
  const out: PrepareRangeProgress[] = [];
  for (const b of batches.filter((x) => x.status === 'running')) {
    const s = await getBatchSummary(b.id);
    if (!s) continue;
    const days = s.days;
    out.push({
      run_id: s.id,
      batch_id: s.id,
      status: 'running',
      from: Math.min(...days),
      to: Math.max(...days),
      concurrency: 4,
      current: s.days_rows
        .filter((d) => d.day_status === 'running')
        .map((d) => d.day),
      done_days: s.days_rows
        .filter(
          (d) =>
            d.day_status === 'ready' || d.day_status === 'ready_with_warnings',
        )
        .map((d) => d.day),
      needs_review_days: [],
      failed_days: s.days_rows
        .filter((d) => d.day_status === 'blocked' || d.day_status === 'lint_skipped')
        .map((d) => d.day),
      skipped_days: s.lint_skipped.map((l) => l.day),
      cost_usd: s.cost_usd,
      stop_requested: false,
    });
  }
  return out;
}

/** @deprecated Use startBatch from batches/start. */
export function beginPrepareRange(opts: {
  from: number;
  to: number;
  concurrency?: number;
  runId?: string;
}): PrepareRangeProgress {
  const from = Math.min(opts.from, opts.to);
  const to = Math.max(opts.from, opts.to);
  return {
    run_id: opts.runId ?? `batch-${from}-${to}`,
    status: 'running',
    from,
    to,
    concurrency: opts.concurrency ?? 4,
    current: [],
    done_days: [],
    needs_review_days: [],
    failed_days: [],
    skipped_days: [],
    cost_usd: 0,
    stop_requested: false,
    message: 'deprecated — POST /api/v2/admin/batches/start',
  };
}

export async function furthestActiveLearnerDay(): Promise<number> {
  if (!mongoConfigured()) return 1;
  await connectMongo();
  const docs = await V2ItemStateModel()
    .find({})
    .select({ introducedDay: 1 })
    .sort({ introducedDay: -1 })
    .limit(1)
    .lean();
  const day = Number(docs[0]?.introducedDay ?? 1);
  return Number.isFinite(day) && day > 0 ? day : 1;
}

/** @deprecated Use startBatch + drainBatches. */
export async function runPrepareDayRange(opts: {
  from: number;
  to: number;
  concurrency?: number;
  targetLang?: string;
  runId?: string;
  includeImages?: boolean;
}): Promise<PrepareRangeProgress> {
  const from = Math.min(opts.from, opts.to);
  const to = Math.max(opts.from, opts.to);
  const days: number[] = [];
  for (let d = from; d <= to; d += 1) days.push(d);
  const result = await startBatch({
    days,
    targetLang: opts.targetLang,
    includeImages: opts.includeImages !== false,
  });
  const summary = await getBatchSummary(result.batch_id);
  return {
    run_id: result.batch_id,
    batch_id: result.batch_id,
    status: result.capped ? 'capped' : 'running',
    from,
    to,
    concurrency: opts.concurrency ?? 4,
    current: [],
    done_days: [],
    needs_review_days: [],
    failed_days: result.lint_skipped.map((l) => l.day),
    skipped_days: result.lint_skipped.map((l) => l.day),
    cost_usd: 0,
    stop_requested: false,
    message: summary?.cap_message ?? undefined,
  };
}

export async function runPrepareKeepAhead(opts?: {
  ahead?: number;
  targetLang?: string;
}): Promise<PrepareRangeProgress> {
  const ahead = opts?.ahead ?? 7;
  const furthest = await furthestActiveLearnerDay();
  const from = furthest + 1;
  const to = furthest + ahead;
  return runPrepareDayRange({
    from,
    to,
    concurrency: 2,
    targetLang: opts?.targetLang,
    runId: `keepahead-${furthest}-${Date.now().toString(36)}`,
  });
}
