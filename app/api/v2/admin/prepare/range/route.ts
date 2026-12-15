/**
 * Range generate → v2_batches (24). Replaces in-memory Map + 25-minute wait.
 */

import { NextResponse, after } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { mongoConfigured } from '@/lib/mongo';
import { startBatch } from '@/lib/v2/generation/batches/start';
import { drainBatches } from '@/lib/v2/generation/batches/drain';
import { listBatches, getBatchSummary } from '@/lib/v2/generation/batches/summary';
import { getCurrentV2User } from '@/lib/v2/auth/session';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET() {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  const batches = await listBatches(10);
  const active = [];
  for (const b of batches.filter((x) => x.status === 'running' || x.status === 'paused')) {
    const s = await getBatchSummary(b.id);
    if (s) active.push(s);
  }
  return NextResponse.json({ active, batches });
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
  const result = await startBatch({
    days,
    targetLang: body?.target_lang ?? 'pt-PT',
    includeImages: body?.include_images !== false,
    createdBy: user?.id,
  });

  after(async () => {
    try {
      await drainBatches({ pool: 'all', batchId: result.batch_id });
    } catch (err) {
      console.error(
        '[v2-admin prepare/range→batch]',
        err instanceof Error ? err.message : err,
      );
    }
  });

  return NextResponse.json({
    queued: true,
    run_id: result.batch_id,
    ...result,
  });
}
