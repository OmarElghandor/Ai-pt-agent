import { NextResponse } from 'next/server';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { isV2Enabled } from '@/lib/v2/flags';
import { mongoConfigured } from '@/lib/mongo';
import { startOrResumeChatSession } from '@/lib/v2/chat';

export const runtime = 'nodejs';

/**
 * Start or resume free-chat v6.
 * Body: { fresh?: boolean } — fresh closes the open session and starts new.
 */
export async function POST(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }
  if (!mongoConfigured()) {
    return NextResponse.json(
      { error: 'MongoDB not configured' },
      { status: 503 },
    );
  }

  const user = await getCurrentV2User();
  if (!user?.id) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    fresh?: boolean;
  } | null;

  try {
    const { session, resumed } = await startOrResumeChatSession({
      userId: user.id,
      fresh: Boolean(body?.fresh),
    });
    return NextResponse.json({
      session_id: session.id,
      resumed,
      messages: session.messages,
    });
  } catch (err) {
    console.error('[api/v2/chat/start]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'start failed' },
      { status: 500 },
    );
  }
}
