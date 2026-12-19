import { NextResponse } from 'next/server';
import { mongoConfigured, connectMongo } from '@/lib/mongo';
import { buildPathPayload } from '@/lib/v2/path';
import { requireV2User } from '@/lib/v2/auth/session';
import {
  mergeLearnerPath,
  resolveLearnerCurrentDay,
} from '@/lib/v2/progress/learnerPath';
import { getImageByKey } from '@/lib/v2/images';
import { storySceneKey } from '@/lib/v2/images/keys';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const __auth = await requireV2User();
  if (__auth.error) return __auth.error;

  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  const url = new URL(req.url);
  const dev = url.searchParams.get('dev') === '1';

  try {
    await connectMongo();
    const payload = await buildPathPayload({
      dev,
      targetLang: __auth.user.target_lang,
    });
    const days = await mergeLearnerPath({
      userId: __auth.user.id,
      timezone: __auth.user.timezone,
      days: payload.days,
      targetLang: payload.target_lang,
    });
    const current_day = resolveLearnerCurrentDay(days);

    let cover_url: string | null = null;
    if (current_day != null) {
      try {
        const img = await getImageByKey(
          storySceneKey(current_day, payload.target_lang),
        );
        if (img?.status === 'ready' && img.url) cover_url = img.url;
      } catch {
        /* mint gradient placeholder */
      }
    }

    return NextResponse.json({
      ...payload,
      days,
      current_day,
      cover_url,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
