import { NextResponse } from 'next/server';
import { getCurrentV2UserId } from '@/lib/v2/auth/session';
import { mongoConfigured } from '@/lib/mongo';
import { getPackByWindowKey } from '@/lib/v2/convoReview/packStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'mongo' }, { status: 503 });
  }
  const userId = await getCurrentV2UserId();
  if (!userId) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const url = new URL(req.url);
  const windowKey = url.searchParams.get('window_key')?.trim();
  if (!windowKey) {
    return NextResponse.json({ error: 'window_key required' }, { status: 400 });
  }

  const pack = await getPackByWindowKey(windowKey);
  if (!pack) {
    return NextResponse.json({
      status: 'missing',
      window_key: windowKey,
    });
  }

  return NextResponse.json({
    status: pack.status,
    window_key: pack.window_key,
    window_days: pack.window_days,
    version: pack.version,
    beat_count: pack.beats.length,
    scene_count: pack.scenes.length,
    warnings: pack.warnings ?? [],
    message:
      pack.status === 'building'
        ? 'بنجهّز المحادثة…'
        : pack.status === 'flagged'
          ? 'المحادثة مش جاهزة النهارده'
          : undefined,
  });
}
