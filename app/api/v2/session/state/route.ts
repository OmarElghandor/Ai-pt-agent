import { NextResponse } from 'next/server';
import { getCurrentV2UserId } from '@/lib/v2/auth/session';
import { isV2Enabled } from '@/lib/v2/flags';
import { flushSessionDirector } from '@/lib/v2/session/orchestrator';
import { getNourSession } from '@/lib/v2/session/store';
import { loadTopicMap } from '@/lib/v2/session/topicMap';

export const runtime = 'nodejs';

/** Harness/debug read of a saved session. User id comes from the session only. */
export async function GET(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }
  const userId = await getCurrentV2UserId();
  if (!userId) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const params = new URL(req.url).searchParams;
  const sessionId = params.get('session_id')?.trim();
  if (!sessionId) {
    return NextResponse.json({ error: 'session_id required' }, { status: 400 });
  }
  if (params.get('wait_director') === '1') {
    await flushSessionDirector(sessionId);
  }
  const session = await getNourSession(sessionId, userId);
  if (!session) {
    return NextResponse.json({ error: 'session not found' }, { status: 404 });
  }
  let topicTitleEg = session.topic;
  let topicTitleTl = session.topic;
  try {
    const map = loadTopicMap(session.topic);
    topicTitleEg = map.title_eg;
    topicTitleTl = map.title_tl;
  } catch {
    /* keep slug fallback */
  }
  return NextResponse.json({
    session,
    topic_title_eg: topicTitleEg,
    topic_title_tl: topicTitleTl,
  });
}
