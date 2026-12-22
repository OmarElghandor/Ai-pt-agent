import { NextResponse } from 'next/server';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { isV2Enabled } from '@/lib/v2/flags';
import { mongoConfigured } from '@/lib/mongo';
import { startNourSession } from '@/lib/v2/session/orchestrator';
import { loadTopicMap } from '@/lib/v2/session/topicMap';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }
  if (!mongoConfigured() && process.env.V2_SESSION_MEMORY_STORE !== '1') {
    return NextResponse.json({ error: 'mongo missing' }, { status: 503 });
  }
  const user = await getCurrentV2User();
  if (!user?.id) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as {
    topic?: string;
    chat_model?: string;
    fresh?: boolean;
  } | null;
  try {
    const session = await startNourSession({
      user,
      topic: body?.topic?.trim() || 'seasons',
      fresh: Boolean(body?.fresh),
      chatModel:
        process.env.NODE_ENV === 'production'
          ? null
          : body?.chat_model ?? null,
    });
    const map = loadTopicMap(session.topic);
    return NextResponse.json({
      session_id: session.id,
      topic: session.topic,
      topic_title_eg: map.title_eg,
      topic_title_tl: map.title_tl,
      status: session.status,
      messages: session.messages,
    });
  } catch (err) {
    console.error('[api/v2/session/start]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'start failed' },
      { status: 500 },
    );
  }
}
