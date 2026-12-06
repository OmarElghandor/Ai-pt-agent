import { NextResponse } from 'next/server';
import { getCurrentV2UserId } from '@/lib/v2/auth/session';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { getPackByWindowKey } from '@/lib/v2/convoReview/packStore';
import {
  loadConvoReviewSession,
  persistConvoReviewSession,
} from '@/lib/v2/convoReview/session';
import { personaliseConvoPack } from '@/lib/v2/convoReview/personalise';
import { runConvoReviewTurn } from '@/lib/v2/convoReview/engine/turn';
import { logConvoReviewAnswer } from '@/lib/v2/convoReview/logAnswer';
import { windowDaysFromKey } from '@/lib/v2/convoReview/windowKey';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: Request) {
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'mongo' }, { status: 503 });
  }
  const userId = await getCurrentV2UserId();
  if (!userId) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    session_id?: string;
    text?: string;
    input_mode?: 'spoken' | 'typed';
    quit?: boolean;
    continue_scene?: boolean;
  };

  if (!body.session_id) {
    return NextResponse.json({ error: 'session_id required' }, { status: 400 });
  }

  await connectMongo();
  const state = await loadConvoReviewSession(body.session_id);
  if (!state || state.user_id !== userId) {
    return NextResponse.json({ error: 'session not found' }, { status: 404 });
  }

  const pack = await getPackByWindowKey(state.window_key);
  if (!pack || pack.status !== 'ready') {
    return NextResponse.json({ error: 'pack not ready' }, { status: 409 });
  }

  const personalised = personaliseConvoPack({
    pack,
    learnerName: state.learner_name,
    learnerGender: state.learner_gender,
  });

  const result = await runConvoReviewTurn({
    state,
    pack,
    beatsById: personalised.beatsById,
    input: {
      text: body.text ?? '',
      input_mode: body.input_mode ?? 'typed',
      quit: body.quit,
      continue_scene: body.continue_scene,
    },
  });

  await persistConvoReviewSession(state);

  const beat = personalised.beatsById[result.beat_id];
  const day = Math.max(
    1,
    ...(state.window_key
      ? windowDaysFromKey(state.window_key)
      : pack.window_days),
  );

  await logConvoReviewAnswer({
    userId,
    sessionId: state.id,
    day,
    packVersion: state.pack_version,
    result,
    itemIds: beat?.targets
      .map((t) => t.item_id)
      .filter((x): x is string => Boolean(x)),
    inputMode: body.input_mode ?? 'typed',
  });

  return NextResponse.json({
    ...result,
    session_status: state.status,
    current_beat_index: state.current_beat_index,
  });
}
