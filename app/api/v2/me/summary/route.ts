import { NextResponse } from 'next/server';
import { requireV2User } from '@/lib/v2/auth/session';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { buildMeSummary } from '@/lib/v2/progress/summary';
import { getEntitlementForUser } from '@/lib/v2/entitlements/store';
import {
  buildUsageSummary,
  persistLearnerTimezone,
} from '@/lib/v2/usage/counters';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const auth = await requireV2User();
  if (auth.error) return auth.error;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'mongo_unavailable' }, { status: 503 });
  }
  await connectMongo();
  const user = await persistLearnerTimezone(auth.user, req);
  const [summary, usage, entitlement] = await Promise.all([
    buildMeSummary(user),
    buildUsageSummary(user),
    getEntitlementForUser(user.id, { userEmail: user.email }),
  ]);
  return NextResponse.json({ ...summary, usage, entitlement });
}
