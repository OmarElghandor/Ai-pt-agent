import { NextResponse } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { mongoConfigured } from '@/lib/mongo';
import { createEpisode, CreateEpisodeError } from '@/lib/v2/library/createEpisode';
import { listEpisodes, parseEpisodeFilters } from '@/lib/v2/library/listEpisodes';
import { libraryErrorResponse } from '@/lib/v2/library/routeErrors';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  const filters = parseEpisodeFilters(new URL(req.url).searchParams);
  const episodes = await listEpisodes(filters);
  return NextResponse.json({ episodes });
}

export async function POST(req: Request) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  try {
    const body = await req.json().catch(() => ({}));
    const user = await getCurrentV2User();
    const created = await createEpisode(body, { by: user?.email });
    return NextResponse.json({ ok: true, episode: created }, { status: 201 });
  } catch (e) {
    if (e instanceof CreateEpisodeError) {
      return NextResponse.json(
        { error: e.message, code: e.code },
        { status: e.status },
      );
    }
    return libraryErrorResponse(e);
  }
}
