import { NextResponse } from 'next/server';
import { getCurrentV2UserId } from '@/lib/v2/auth/session';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { getPackByWindowKey } from '@/lib/v2/convoReview/packStore';
import {
  loadConvoReviewSession,
  persistConvoReviewSession,
} from '@/lib/v2/convoReview/session';
import { personaliseConvoPack } from '@/lib/v2/convoReview/personalise';
import {
  currentBeatView,
  runConvoReviewTurn,
} from '@/lib/v2/convoReview/engine/turn';
import { logConvoReviewAnswer } from '@/lib/v2/convoReview/logAnswer';
import { windowDaysFromKey } from '@/lib/v2/convoReview/windowKey';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: Request) {
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'mongo' }, { status: 503 });
  }
  const { getCurrentV2User } = await import('@/lib/v2/auth/session');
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
  const usageGate = await guardPaidCall(user, req, 'review_turns');
  if (usageGate.blocked) return usageGate.blocked;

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

  const view = currentBeatView(state, pack, personalised.beatsById);
  const shown = {
    ...result.shown,
    scene_id: result.scene?.id ?? view.scene?.id,
    scene_title: result.scene?.title_eg ?? view.scene?.title_eg,
    speaker: view.beat?.speaker ?? beat?.speaker,
    character_ar: view.beat?.line_ar ?? beat?.line_ar,
    help_first_words: view.beat?.help_first_words,
  };

  await recordUsageSuccess(usageGate.user, 'review_turns');

  return NextResponse.json({
    ...result,
    shown,
    session_status: state.status,
    current_beat_index: state.current_beat_index,
    current: {
      beat_id: view.beat?.id,
      beat_kind: view.beat?.kind,
      scene_id: view.beat?.scene,
      scene_title: view.scene?.title_eg,
      narration_eg: view.narration_eg,
      character_line: view.character_line,
      character_ar: view.beat?.line_ar,
      speaker: view.beat?.speaker,
      help_first_words: view.beat?.help_first_words,
    },
  });
}
