import { NextResponse } from 'next/server';
import { getV2ChatCorrectModel } from '@/lib/model';
import { getCurrentV2UserId } from '@/lib/v2/auth/session';
import { isV2Enabled } from '@/lib/v2/flags';
import {
  freeTextSoftDropReason,
  gradeFreeTextDetailed,
} from '@/lib/v2/grader';
import { shouldFireFreeTextCorrection } from '@/lib/v2/convo/correction/shouldFire';
import { learnerCurrentDay } from '@/lib/v2/progress/learnerDay';
import {
  extractPtOnly,
  getChatSession,
  lastAssistantText,
  writeChatMistake,
} from '@/lib/v2/chat';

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
    return NextResponse.json({ correction: null, raw: '', timeouts: 0 });
  }

  const session = await getChatSession(sessionId, userId);
  if (!session) {
    return NextResponse.json({ error: 'session not found' }, { status: 404 });
  }

  // Detagged PT-only context — never dump Arabic + <pt> tags into CHARACTER_LAST_TL.
  const fromBody = body?.character_tl?.trim();
  const fromSession = lastAssistantText(session);
  const character_tl =
    fromBody ||
    (fromSession ? extractPtOnly(fromSession) : undefined) ||
    undefined;

  // Lesson turns: match/judge own correction via «قولها تاني» — skip grader.
  if (session.lesson?.status === 'active') {
    return NextResponse.json({ correction: null, raw: '', timeouts: 0 });
  }

  try {
    const { correction, raw, timeouts } = await gradeFreeTextDetailed({
      answer: text,
      character_tl,
      level: 'A1',
      model: getV2ChatCorrectModel(),
      chatLenient: true,
    });

    if (
      !correction.has_error ||
      (correction.severity !== 'accent' && correction.severity !== 'error')
    ) {
      const drop = freeTextSoftDropReason(raw, text, {
        chatLenient: true,
        character_tl,
      });
      if (drop) {
        console.info(
          JSON.stringify({
            tag: 'v2_chat_correct_drop',
            reason: drop,
            answer: text.slice(0, 120),
            raw: raw.slice(0, 400),
          }),
        );
      }
      return NextResponse.json({ correction: null, raw, timeouts });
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
        main_error: correction.main_error,
      },
      raw,
      timeouts,
    });
  } catch (err) {
    console.error('[api/v2/chat/correct]', err);
    return NextResponse.json({ correction: null, raw: '', timeouts: 0 });
  }
}
