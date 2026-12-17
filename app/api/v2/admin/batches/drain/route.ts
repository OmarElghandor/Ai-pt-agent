/**
 * Dual-pool batch drain. Admin session OR DRAIN_SECRET header (24 §6.1).
 * Registers an in-process continue scheduler so chains work without DRAIN_SECRET.
 * Always connectMongo before any job query — cold Vercel isolates otherwise hit
 * Mongoose buffering timeouts and never schedule after().
 */

import { NextResponse, after } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  drainBatches,
  drainSecretOk,
  countBatchWorkLeft,
  setBatchDrainContinueScheduler,
  type DrainPool,
} from '@/lib/v2/generation/batches/drain';
import { DRAIN_DEADLINE_MS } from '@/lib/v2/generation/batches/concurrency';

export const runtime = 'nodejs';
export const maxDuration = 300;

async function authorize(req: Request): Promise<Response | null> {
  if (drainSecretOk(req)) return null;
  return denyUnlessV2Admin();
}

function installContinueScheduler() {
  setBatchDrainContinueScheduler(({ pool, batchId }) => {
    after(async () => {
      try {
        await drainBatches({
          pool,
          deadlineMs: DRAIN_DEADLINE_MS,
          batchId,
          preferInProcessContinue: true,
        });
      } catch (err) {
        console.error(
          '[v2-batches] chained drain failed',
          err instanceof Error ? err.message : err,
        );
      }
    });
  });
}

export async function POST(req: Request) {
  const denied = await authorize(req);
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  await connectMongo();

  const body = (await req.json().catch(() => ({}))) as {
    pool?: DrainPool | 'all';
    batch_id?: string;
  };
  const pool = body.pool ?? 'all';

  let left: number | null = null;
  let countFailed = false;
  try {
    left = await countBatchWorkLeft(body.batch_id);
  } catch (err) {
    countFailed = true;
    console.error(
      '[v2-batches] countBatchWorkLeft failed — assuming work',
      err instanceof Error ? err.message : err,
    );
  }

  if (!countFailed && left === 0) {
    return NextResponse.json({
      ok: true,
      started: false,
      reason: 'no_work',
      results: [],
    });
  }

  installContinueScheduler();

  after(async () => {
    try {
      await drainBatches({
        pool,
        deadlineMs: DRAIN_DEADLINE_MS,
        batchId: body.batch_id,
        preferInProcessContinue: true,
      });
    } catch (err) {
      console.error(
        '[v2-batches] drain failed',
        err instanceof Error ? err.message : err,
      );
    }
  });

  return NextResponse.json({
    ok: true,
    started: true,
    pool,
    work_left: left ?? -1,
    count_failed: countFailed || undefined,
  });
}
