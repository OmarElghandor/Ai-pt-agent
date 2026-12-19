import { NextResponse } from 'next/server';
import { requireV2User } from '@/lib/v2/auth/session';
import { isV2Enabled } from '@/lib/v2/flags';
import {
  buildUsageSummary,
  persistLearnerTimezone,
} from '@/lib/v2/usage/counters';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }
  const result = await requireV2User();
  if (result.error) return result.error;
  const user = await persistLearnerTimezone(result.user, req);
  const usage = await buildUsageSummary(user);
  return NextResponse.json(usage);
}
