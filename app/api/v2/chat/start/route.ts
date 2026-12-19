import { NextResponse } from 'next/server';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { isV2Enabled } from '@/lib/v2/flags';
import { mongoConfigured } from '@/lib/mongo';
import {
  newLessonState,
  planFromBank,
  startOrResumeChatSession,
  type ChatMode,
} from '@/lib/v2/chat';

export const runtime = 'nodejs';

/**
 * Start or resume chat session (§0).
 * Free mode always starts fresh (new empty session). Custom resumes unless
 * fresh / bank_topic_id.
 * Body: {
 *   fresh?: boolean,
 *   mode?: 'free' | 'custom',
 *   bank_topic_id?: string  // custom only — starts bank block 0 immediately
 * }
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
  const { aiConsentMissingResponse } = await import('@/lib/v2/auth/aiConsent');
  const consentBlock = aiConsentMissingResponse(user);
  if (consentBlock) return consentBlock;

  const body = (await req.json().catch(() => null)) as {
    fresh?: boolean;
    mode?: string;
    bank_topic_id?: string;
  } | null;

  const mode: ChatMode = body?.mode === 'custom' ? 'custom' : 'free';
  const bankTopicId = body?.bank_topic_id?.trim() || null;

  let lesson = null;
  if (mode === 'custom' && bankTopicId) {
    const plan = planFromBank(bankTopicId, 0);
    if (!plan) {
      return NextResponse.json(
        { error: 'unknown_bank_topic', bank_topic_id: bankTopicId },
        { status: 400 },
      );
    }
    lesson = newLessonState(plan, {
      block_index: 0,
      bank_topic_id: bankTopicId,
    });
  }

  try {
    const { session, resumed } = await startOrResumeChatSession({
      userId: user.id,
      // كلام حر: always a new session on open (client may omit fresh).
      fresh: mode === 'free' || Boolean(body?.fresh) || Boolean(lesson),
      mode,
      lesson,
    });
    return NextResponse.json({
      session_id: session.id,
      mode: session.mode,
      resumed,
      messages: session.messages,
      lesson: session.lesson ?? null,
    });
  } catch (err) {
    console.error('[api/v2/chat/start]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'start failed' },
      { status: 500 },
    );
  }
}
