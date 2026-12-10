import { NextResponse } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2CustomItemModel } from '@/lib/v2/mongo/models';

export const runtime = 'nodejs';

/** List pool items with draft English base (X0 admin). */
export async function GET() {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  await connectMongo();
  const rows = await V2CustomItemModel()
    .find({ en_status: 'draft' })
    .select({
      id: 1,
      tl: 1,
      ar: 1,
      meaning: 1,
      pivot: 1,
      concept: 1,
      transfer: 1,
      source: 1,
      en_status: 1,
    })
    .sort({ updatedAt: -1 })
    .limit(500)
    .lean();

  return NextResponse.json({
    count: rows.length,
    items: rows.map((d) => ({
      id: String(d.id),
      tl: String(d.tl ?? ''),
      ar: String(d.ar ?? ''),
      meaning: d.meaning ?? {},
      pivot: d.pivot ?? null,
      concept: d.concept ? String(d.concept) : null,
      transfer: d.transfer ? String(d.transfer) : null,
      source: d.source ? String(d.source) : null,
      en_status: String(d.en_status ?? 'draft'),
    })),
  });
}

export async function POST(req: Request) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  const body = (await req.json().catch(() => ({}))) as {
    action?: 'approve';
    ids?: string[];
  };
  if (body.action !== 'approve' || !Array.isArray(body.ids) || !body.ids.length) {
    return NextResponse.json({ error: 'need action approve + ids' }, { status: 400 });
  }
  await connectMongo();
  const res = await V2CustomItemModel().updateMany(
    { id: { $in: body.ids.map(String) } },
    { $set: { en_status: 'approved' } },
  );
  return NextResponse.json({
    ok: true,
    modified: res.modifiedCount ?? 0,
  });
}