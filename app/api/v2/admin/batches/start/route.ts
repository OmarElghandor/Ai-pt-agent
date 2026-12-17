/**
 * Start a bulk lesson+images batch. Returns in < 2s; kicks drain route work via after().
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
import { getCurrentV2User } from '@/lib/v2/auth/session';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(req: Request) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    days?: number[];
    from?: number;
    to?: number;
    target_lang?: string;
    include_images?: boolean;
  };

  let days = Array.isArray(body.days)
    ? body.days.map(Number).filter((d) => Number.isFinite(d) && d >= 1)
    : [];
  if (!days.length && body.from != null && body.to != null) {
    const from = Math.min(Number(body.from), Number(body.to));
    const to = Math.max(Number(body.from), Number(body.to));
    for (let d = from; d <= to; d += 1) days.push(d);
  }
  if (!days.length) {
    return NextResponse.json({ error: 'days required' }, { status: 400 });
  }

  const user = await getCurrentV2User().catch(() => null);
  let result;
  try {
    result = await startBatch({
      days,
      targetLang: body.target_lang ?? 'pt-PT',
      includeImages: body.include_images !== false,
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
        console.error('[v2-batches] chained drain', e);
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
        '[v2-batches] start after-drain failed',
        err instanceof Error ? err.message : err,
      );
    }
  });

  return NextResponse.json({
    ok: true,
    ...result,
  });
}
