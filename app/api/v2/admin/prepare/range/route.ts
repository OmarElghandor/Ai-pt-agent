/**
 * Range generate → v2_batches (24). Replaces in-memory Map + 25-minute wait.
 */

import { NextResponse, after } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { mongoConfigured } from '@/lib/mongo';
import {
  OverlappingBatchError,
  startBatch,
} from '@/lib/v2/generation/batches/start';
import {
  drainBatches,
  setBatchDrainContinueScheduler,
} from '@/lib/v2/generation/batches/drain';
import { DRAIN_DEADLINE_MS } from '@/lib/v2/generation/batches/concurrency';
import {
  listBatches,
  getBatchSummary,
} from '@/lib/v2/generation/batches/summary';
import { listActivePrepareRanges } from '@/lib/v2/generation/prepare/range';
import { getCurrentV2User } from '@/lib/v2/auth/session';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function GET() {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  const batches = await listBatches(10);
  const activeSummaries = [];
  for (const b of batches.filter(
    (x) => x.status === 'running' || x.status === 'paused',
  )) {
    const s = await getBatchSummary(b.id);
    if (s) activeSummaries.push(s);
  }
  // Legacy shape for older UI + full BatchSummary for the new banner.
  const active = await listActivePrepareRanges();
  return NextResponse.json({
    active,
    batches: activeSummaries,
    summaries: activeSummaries,
  });
}

export async function POST(req: Request) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  const body = (await req.json().catch(() => null)) as {
    from?: number;
    to?: number;
    days?: number[];
    include_images?: boolean;
    target_lang?: string;
  } | null;

  let days: number[] = [];
  if (Array.isArray(body?.days)) {
    days = body!.days!.map(Number).filter((d) => Number.isFinite(d) && d >= 1);
  } else {
    const from = Number(body?.from);
    const to = Number(body?.to);
    if (
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      from < 1 ||
      to < 1 ||
      Math.abs(to - from) > 40
    ) {
      return NextResponse.json({ error: 'invalid range' }, { status: 400 });
    }
    const lo = Math.min(from, to);
    const hi = Math.max(from, to);
    for (let d = lo; d <= hi; d += 1) days.push(d);
  }

  const user = await getCurrentV2User().catch(() => null);
  let result;
  try {
    result = await startBatch({
      days,
      targetLang: body?.target_lang ?? 'pt-PT',
      includeImages: body?.include_images !== false,
      createdBy: user?.id,
    });
  } catch (err) {
    if (err instanceof OverlappingBatchError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          batch_id: err.batch_id,
          overlapping_days: err.overlapping_days,
          run_id: err.batch_id,
        },
        { status: 409 },
      );
    }
    throw err;
  }

  setBatchDrainContinueScheduler(({ pool, batchId }) => {
    after(async () => {
      try {
        await drainBatches({
          pool,
          deadlineMs: DRAIN_DEADLINE_MS,
          batchId,
          preferInProcessContinue: true,
        });
      } catch (e) {
        console.error('[v2-admin prepare/range chained]', e);
      }
    });
  });

  after(async () => {
    try {
      await drainBatches({
        pool: 'all',
        batchId: result.batch_id,
        deadlineMs: DRAIN_DEADLINE_MS,
        preferInProcessContinue: true,
      });
    } catch (err) {
      console.error(
        '[v2-admin prepare/range→batch]',
        err instanceof Error ? err.message : err,
      );
    }
  });

  const summary = await getBatchSummary(result.batch_id);
  return NextResponse.json({
    queued: true,
    ...result,
    run_id: result.batch_id,
    summary,
    progress: summary
      ? {
          run_id: summary.id,
          status: summary.status === 'paused' ? 'stopped' : 'running',
          from: Math.min(...summary.days),
          to: Math.max(...summary.days),
          concurrency: 4,
          current: summary.days_rows
            .filter((d) => d.day_status === 'running')
            .map((d) => d.day),
          done_days: summary.days_rows
            .filter(
              (d) =>
                d.day_status === 'ready' ||
                d.day_status === 'ready_with_warnings',
            )
            .map((d) => d.day),
          needs_review_days: [],
          failed_days: summary.days_rows
            .filter(
              (d) =>
                d.day_status === 'blocked' || d.day_status === 'lint_skipped',
            )
            .map((d) => d.day),
          skipped_days: summary.lint_skipped.map((l) => l.day),
          cost_usd: summary.cost_usd,
          stop_requested: summary.status === 'paused',
        }
      : undefined,
  });
}
