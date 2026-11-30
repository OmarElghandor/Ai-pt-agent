import { NextResponse } from 'next/server';
import { getCurrentV2UserId } from '@/lib/v2/auth/session';
import { isV2Enabled } from '@/lib/v2/flags';
import { mongoConfigured } from '@/lib/mongo';
import {
  listProgressForUser,
  upsertProgress,
} from '@/lib/v2/library/progress';

export const runtime = 'nodejs';

export async function GET() {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  const userId = await getCurrentV2UserId();
  if (!userId) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  if (!mongoConfigured()) {
    return NextResponse.json({ progress: [] });
  }
  const progress = await listProgressForUser(userId);
  return NextResponse.json({ progress });
}

export async function POST(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  const userId = await getCurrentV2UserId();
  if (!userId) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  const body = (await req.json()) as {
    episode_id: string;
    last_line?: number;
    finished?: boolean;
  };
  if (!body.episode_id) {
    return NextResponse.json({ error: 'episode_id required' }, { status: 400 });
  }
  const row = await upsertProgress(userId, body.episode_id, {
    last_line: body.last_line,
    finished: body.finished,
  });
  return NextResponse.json({ progress: row });
}
