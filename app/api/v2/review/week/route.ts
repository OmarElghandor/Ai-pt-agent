import { NextResponse } from 'next/server';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { mongoConfigured } from '@/lib/mongo';
import { isV2Enabled } from '@/lib/v2/flags';
import { getOrCreateWeekReview } from '@/lib/v2/practice/weekReviewStore';
import {
  dayOverrideFromSearch,
  DEFAULT_TARGET_LANG,
  resolveLearnerDay,
} from '@/lib/v2/progress/learnerDay';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  const user = await getCurrentV2User();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const userId = user.id;
  const target_lang = user.target_lang || DEFAULT_TARGET_LANG;
  const url = new URL(req.url);
  const weekRaw = Number(url.searchParams.get('week'));
  if (!Number.isFinite(weekRaw) || weekRaw < 1) {
    return NextResponse.json({ error: 'week required' }, { status: 400 });
  }
  const currentDay = await resolveLearnerDay(
    userId,
    url.searchParams.has('day')
      ? dayOverrideFromSearch(url.searchParams.get('day'))
      : null,
    target_lang,
  );
  const tz =
    req.headers.get('x-timezone') ??
    url.searchParams.get('tz') ??
    'UTC';
  const repeat = url.searchParams.get('repeat') === '1';

  const session = await getOrCreateWeekReview({
    user_id: userId,
    week: Math.floor(weekRaw),
    currentDay,
    timeZone: tz,
    target_lang,
    repeat,
  });

  return NextResponse.json({
    ...session,
    current_day: currentDay,
  });
}
