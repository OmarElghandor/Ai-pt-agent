import { NextResponse } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2ImageModel } from '@/lib/v2/mongo/models';

export const runtime = 'nodejs';

/** List G0 MAI spike images (`spike.mai.*`) for admin review. */
export async function GET() {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  await connectMongo();
  const docs = await V2ImageModel()
    .find({ key: { $regex: /^spike\.mai\./ } })
    .sort({ key: 1 })
    .lean();

  const images = docs.map((d) => ({
    key: d.key,
    status: d.status,
    type: d.type ?? null,
    url: d.url ?? null,
    cost_usd: d.cost_usd ?? 0,
    qa_ok:
      d.qa && typeof d.qa === 'object' && 'ok' in d.qa
        ? Boolean((d.qa as { ok?: boolean }).ok)
        : null,
    prompt: d.prompt ?? null,
    model:
      d.spec &&
      typeof d.spec === 'object' &&
      d.spec !== null &&
      'spike' in d.spec &&
      typeof (d.spec as { spike?: { model?: string } }).spike?.model === 'string'
        ? (d.spec as { spike: { model: string } }).spike.model
        : null,
    ref_accepted:
      d.spec &&
      typeof d.spec === 'object' &&
      d.spec !== null &&
      'spike' in d.spec
        ? ((d.spec as { spike?: { ref_accepted?: boolean | null } }).spike
            ?.ref_accepted ?? null)
        : null,
    updatedAt: d.updatedAt ?? null,
  }));

  return NextResponse.json({
    n: images.length,
    ready: images.filter((i) => i.status === 'ready' && i.url).length,
    images,
  });
}
