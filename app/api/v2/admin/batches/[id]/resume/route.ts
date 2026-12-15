import { NextResponse, after } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { resumeBatch } from '@/lib/v2/generation/batches/control';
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
  const ok = await resumeBatch(id);
  if (ok) {
    after(async () => {
      try {
        await drainBatches({ pool: 'all', batchId: id });
      } catch (err) {
        console.error('[v2-batches] resume drain', err);
      }
    });
  }
  return NextResponse.json({ ok });
}
