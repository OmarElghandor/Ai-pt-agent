import { NextResponse, after } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { mongoConfigured } from '@/lib/mongo';
import { skipSoftJob } from '@/lib/v2/generation/batches/control';
import { drainBatches } from '@/lib/v2/generation/batches/drain';
import { getJob } from '@/lib/v2/generation/jobs';

export const runtime = 'nodejs';

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ jobId: string }> },
) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  const { jobId } = await ctx.params;
  const ok = await skipSoftJob(jobId);
  if (!ok) {
    return NextResponse.json(
      { error: 'cannot skip this job' },
      { status: 400 },
    );
  }
  const job = await getJob(jobId);
  if (job?.batch_id) {
    after(async () => {
      try {
        await drainBatches({ pool: 'all', batchId: job.batch_id! });
      } catch {
        /* ignore */
      }
    });
  }
  return NextResponse.json({ ok: true, job_id: jobId });
}
