import { NextResponse } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { cancelBatch } from '@/lib/v2/generation/batches/control';

export const runtime = 'nodejs';

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  const { id } = await ctx.params;
  const result = await cancelBatch(id);
  return NextResponse.json({ ok: true, ...result });
}
