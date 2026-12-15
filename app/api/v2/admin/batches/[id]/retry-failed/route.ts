import { NextResponse, after } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { retryFailedInBatch } from '@/lib/v2/generation/batches/control';
import { drainBatches } from '@/lib/v2/generation/batches/drain';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  const { id } = await ctx.params;
  const result = await retryFailedInBatch(id);
  after(async () => {
    try {
      await drainBatches({ pool: 'all', batchId: id });
    } catch (err) {
      console.error('[v2-batches] retry-failed drain', err);
    }
  });
  return NextResponse.json({ ok: true, ...result });
}
