import { NextResponse } from 'next/server';
import {
  getCurrentV2User,
  getCurrentV2UserId,
  learnerGenderFromUser,
} from '@/lib/v2/auth/session';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2LessonProgressModel } from '@/lib/v2/mongo/models';
import {
  currentDayFromCompleted,
  dayOverrideFromSearch,
  DEFAULT_TARGET_LANG,
} from '@/lib/v2/progress/learnerDay';
import { startOrResumeConvoReview } from '@/lib/v2/convoReview/session';
import { currentBeatView } from '@/lib/v2/convoReview/engine/turn';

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
    day?: number | string;
    window_key?: string;
  };

  await connectMongo();
  const completed = await V2LessonProgressModel()
    .find({
      user_id: userId,
      target_lang: DEFAULT_TARGET_LANG,
      status: 'completed',
    })
    .select('day')
    .lean();
  const completedDays = completed.map((d) => Number(d.day));
  const dayOverride = dayOverrideFromSearch(
    body.day != null ? String(body.day) : undefined,
  );
  const currentDay = dayOverride ?? currentDayFromCompleted(completedDays);

  const user = await getCurrentV2User();
  const gender = learnerGenderFromUser(user);
  const name =
    (user as { name?: string } | null)?.name?.trim() ||
    (user as { username?: string } | null)?.username?.trim() ||
    'Omar';

  const result = await startOrResumeConvoReview({
    userId,
    currentDay,
    completedDays,
    learnerName: name,
    learnerGender: gender,
    windowKey: body.window_key,
    asyncBuild: true,
  });

  if (result.status === 'empty') {
    return NextResponse.json({ status: 'empty' });
  }
  if (result.status === 'building') {
    return NextResponse.json({
      status: 'building',
      window_key: result.window_key,
      window_days: result.window_days,
      message: 'بنجهّز المحادثة…',
    });
  }
  if (result.status === 'flagged') {
    return NextResponse.json({
      status: 'flagged',
      window_key: result.window_key,
      message: 'المحادثة مش جاهزة النهارده',
    });
  }

  const view = currentBeatView(
    result.session,
    result.pack,
    result.beatsById,
  );

  return NextResponse.json({
    status: 'ready',
    window_key: result.window_key,
    window_days: result.window_days,
    session_id: result.session.id,
    pack_version: result.pack.version,
    scenes: result.pack.scenes,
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
    learner_name: result.session.learner_name,
  });
}
