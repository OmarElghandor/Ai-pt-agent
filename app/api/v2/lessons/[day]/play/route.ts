import { NextResponse } from 'next/server';
import { requireV2User } from '@/lib/v2/auth/session';
import { mongoConfigured } from '@/lib/mongo';
import { loadLessonPlay } from '@/lib/v2/apiLoaders/lessonPlay';

export const runtime = 'nodejs';

/**
 * Full lesson player payload for chat + pages mode (B13 / MB1).
 * Includes pack, story, chat_script, resume turn index, and day steps.
 */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ day: string }> },
) {
  const auth = await requireV2User();
  if (auth.error) return auth.error;

  if (!mongoConfigured()) {
    return NextResponse.json(
      { code: 'MONGO_UNAVAILABLE', error: 'mongo_unavailable' },
      { status: 503 },
    );
  }

  const { day: dayRaw } = await ctx.params;
  const day = Number(dayRaw);
  if (!Number.isInteger(day) || day < 1) {
    return NextResponse.json(
      { code: 'VALIDATION_FAILED', error: 'invalid day' },
      { status: 400 },
    );
  }

  const payload = await loadLessonPlay({ day, user: auth.user });
  if (!payload) {
    return NextResponse.json(
      { code: 'NOT_FOUND', error: 'not found' },
      { status: 404 },
    );
  }

  return NextResponse.json(payload);
}
