import { NextResponse } from 'next/server';
import { getCurrentV2UserId } from '@/lib/v2/auth/session';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { hydrateCustomFaces } from '@/lib/v2/decks/session';
import { isV2Enabled } from '@/lib/v2/flags';

export const runtime = 'nodejs';

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ itemId: string }> },
) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  const userId = await getCurrentV2UserId();
  if (!userId) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const { itemId: raw } = await ctx.params;
  const itemId = decodeURIComponent(raw ?? '').trim();
  if (!itemId) {
    return NextResponse.json({ error: 'item_id required' }, { status: 400 });
  }

  await connectMongo();
  const faces = await hydrateCustomFaces([itemId]);
  const face = faces.get(itemId);
  if (!face) {
    return NextResponse.json({ error: 'item_not_found' }, { status: 404 });
  }

  return NextResponse.json({ item_id: itemId, face });
}
