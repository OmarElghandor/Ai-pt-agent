import { NextResponse } from 'next/server';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { isV2Enabled } from '@/lib/v2/flags';
import { V2ReportModel } from '@/lib/v2/mongo/models';

export const runtime = 'nodejs';

/**
 * POST /api/v2/reports
 * - Content: { day, note, item_id | question_id }
 * - AI reply (B6): { kind: 'ai_reply', note, message_text, surface?, session_id? }
 *   pair/course taken from the signed-in user when present.
 */
export async function POST(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  const user = await getCurrentV2User();
  if (!user?.id) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    kind?: string;
    item_id?: string;
    question_id?: string;
    day?: number;
    note?: string;
    message_text?: string;
    session_id?: string;
    surface?: string;
    pair_id?: string;
    course_id?: string;
  } | null;

  const note = body?.note?.trim();
  if (!note) {
    return NextResponse.json({ error: 'note required' }, { status: 400 });
  }

  const kind = body?.kind === 'ai_reply' ? 'ai_reply' : 'content';

  if (kind === 'content') {
    if (typeof body?.day !== 'number') {
      return NextResponse.json({ error: 'day required' }, { status: 400 });
    }
    if (!body.item_id && !body.question_id) {
      return NextResponse.json(
        { error: 'item_id or question_id required' },
        { status: 400 },
      );
    }
  } else if (!body?.message_text?.trim()) {
    return NextResponse.json(
      { error: 'message_text required' },
      { status: 400 },
    );
  }

  const course =
    body?.course_id?.trim() ||
    (user as { active_course?: string | null }).active_course ||
    null;
  const pair =
    body?.pair_id?.trim() ||
    (course ? course.split('-').slice(0, 2).join('-') : null);

  const surfaceRaw = body?.surface?.trim();
  const surface =
    surfaceRaw === 'chat' ||
    surfaceRaw === 'roleplay' ||
    surfaceRaw === 'lesson' ||
    surfaceRaw === 'practice' ||
    surfaceRaw === 'other'
      ? surfaceRaw
      : kind === 'ai_reply'
        ? 'other'
        : undefined;

  await connectMongo();
  const doc = await V2ReportModel().create({
    kind,
    item_id: body?.item_id || undefined,
    question_id: body?.question_id || undefined,
    day: kind === 'content' ? body!.day : 0,
    note: note.slice(0, 2000),
    user_id: user.id,
    message_text:
      kind === 'ai_reply'
        ? body!.message_text!.trim().slice(0, 4000)
        : undefined,
    session_id: body?.session_id?.trim() || undefined,
    pair_id: pair || undefined,
    course_id: course || undefined,
    surface,
    status: 'open',
  });

  return NextResponse.json({ id: String(doc._id), ok: true });
}
