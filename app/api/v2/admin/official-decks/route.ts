import { NextResponse } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { mongoConfigured } from '@/lib/mongo';
import { listAdminOfficialDecks } from '@/lib/v2/decks/admin';

export const runtime = 'nodejs';
/** Levels tab batches image status; keep headroom if Mongo is slow. */
export const maxDuration = 60;

export async function GET(req: Request) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  const tab = new URL(req.url).searchParams.get('tab')?.trim() || undefined;
  const decks = await listAdminOfficialDecks({ tab });
  return NextResponse.json({ decks });
}
