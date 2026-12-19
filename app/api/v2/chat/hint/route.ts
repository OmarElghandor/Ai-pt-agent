import { NextResponse } from 'next/server';
import { getCurrentV2User, getCurrentV2UserId } from '@/lib/v2/auth/session';
import { isV2Enabled } from '@/lib/v2/flags';
import {
  currentTask,
  generateChatHint,
  getChatSession,
  lastAssistantText,
  preferredAcceptedTl,
} from '@/lib/v2/chat';
import { learnerCurrentDay } from '@/lib/v2/progress/learnerDay';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }
  const user = await getCurrentV2User();
  const userId = user?.id ?? (await getCurrentV2UserId());
  if (!userId || !user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const { aiConsentMissingResponse } = await import('@/lib/v2/auth/aiConsent');
  const consentBlock = aiConsentMissingResponse(user);
  if (consentBlock) return consentBlock;
  const { guardPaidCall, recordUsageSuccess } = await import(
    '@/lib/v2/usage/counters'
  );
  const usageGate = await guardPaidCall(user, req, 'explain_answers');
  if (usageGate.blocked) return usageGate.blocked;

  const body = (await req.json().catch(() => null)) as {
    session_id?: string;
  } | null;
  const sessionId = body?.session_id?.trim();
  if (!sessionId) {
    return NextResponse.json({ error: 'session_id required' }, { status: 400 });
  }

  const session = await getChatSession(sessionId, userId);
  if (!session) {
    return NextResponse.json({ error: 'session not found' }, { status: 404 });
  }

  const last = lastAssistantText(session);
  const lesson = session.lesson;
  const lessonTask =
    lesson?.status === 'active' ? currentTask(lesson) : null;
  if (!last && !lessonTask) {
    return NextResponse.json({ error: 'no_nour_message' }, { status: 400 });
  }

  const day = await learnerCurrentDay(userId);
  const hint = await generateChatHint({
    lastNourMessage: last ?? '',
    level: `A1, day ${day}`,
    taskEg: lessonTask?.eg ?? null,
    preferredTl: lessonTask
      ? preferredAcceptedTl(lessonTask.accepted_tl, null)
      : null,
  });
  if (!hint) {
    return NextResponse.json({ error: 'hint_failed' }, { status: 502 });
  }
  await recordUsageSuccess(usageGate.user, 'explain_answers');
  return NextResponse.json(hint);
}
