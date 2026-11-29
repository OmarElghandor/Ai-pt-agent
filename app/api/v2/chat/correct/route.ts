import { NextResponse } from 'next/server';
import { getV2ChatCorrectModel } from '@/lib/model';
import { getCurrentV2UserId } from '@/lib/v2/auth/session';
import { isV2Enabled } from '@/lib/v2/flags';
import { gradeFreeText } from '@/lib/v2/grader';
import { shouldFireFreeTextCorrection } from '@/lib/v2/convo/correction/shouldFire';
import { learnerCurrentDay } from '@/lib/v2/progress/learnerDay';
import { getChatSession, lastAssistantText, writeChatMistake } from '@/lib/v2/chat';

export const runtime = 'nodejs';

/**
 * Parallel free-chat correction. Never on the turn stream path.
 * Shows card for accent + error; writes answers only for error.
 */
export async function POST(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }
  const userId = await getCurrentV2UserId();
  if (!userId) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    session_id?: string;
    text?: string;
    character_tl?: string;
  } | null;

  const sessionId = body?.session_id?.trim();
  const text = body?.text?.trim() ?? '';
  if (!sessionId || !text) {
    return NextResponse.json(
      { error: 'session_id and text required' },
      { status: 400 },
    );
  }

  if (!shouldFireFreeTextCorrection({ learnerText: text })) {
    return NextResponse.json({ correction: null });
  }

  const session = await getChatSession(sessionId, userId);
  if (!session) {
    return NextResponse.json({ error: 'session not found' }, { status: 404 });
  }

  const character_tl =
    body?.character_tl?.trim() || lastAssistantText(session) || undefined;

  try {
    const correction = await gradeFreeText({
      answer: text,
      character_tl,
      level: 'A1',
      model: getV2ChatCorrectModel(),
    });

    if (
      !correction.has_error ||
      (correction.severity !== 'accent' && correction.severity !== 'error')
    ) {
      return NextResponse.json({ correction: null });
    }

    if (correction.severity === 'error') {
      const day = await learnerCurrentDay(userId);
      void writeChatMistake({
        userId,
        sessionId,
        day,
        learnerText: text,
        correction,
      }).catch((err) => console.error('[chat/correct] write', err));
    }

    return NextResponse.json({
      correction: {
        severity: correction.severity,
        corrected_tl: correction.corrected_tl,
        changes: correction.changes,
        note_eg: correction.note_eg,
        ar: correction.ar,
        original: text,
      },
    });
  } catch (err) {
    console.error('[api/v2/chat/correct]', err);
    return NextResponse.json({ correction: null });
  }
}
