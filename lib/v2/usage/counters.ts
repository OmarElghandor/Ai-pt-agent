import { NextResponse } from 'next/server';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { getEntitlementForUser } from '@/lib/v2/entitlements/store';
import type { V2User } from '@/lib/v2/auth/types';
import { localDateString } from '@/lib/v2/progress/localDate';
import { DEFAULT_LEARNER_TIMEZONE } from '@/lib/v2/progress/lessonProgressTypes';
import {
  USAGE_KINDS,
  USAGE_LIMITS,
  limitFor,
  type UsageKind,
  type UsageTier,
} from './config';
import { V2UsageCounterModel } from './models';
import { timezoneFromRequest } from './timezone';

export type UsageKindSummary = {
  used: number;
  limit: number;
  remaining: number;
  resets_at: string;
};

export type UsageSummary = {
  tier: UsageTier;
  day: string;
  timezone: string;
  kinds: Record<UsageKind, UsageKindSummary>;
  limits: typeof USAGE_LIMITS;
};

export type LimitReachedBody = {
  code: 'LIMIT_REACHED';
  kind: UsageKind;
  resets_at: string;
  used: number;
  limit: number;
  subscriber_limit: number;
};

function learnerTz(user: Pick<V2User, 'timezone'>): string {
  return (user.timezone ?? '').trim() || DEFAULT_LEARNER_TIMEZONE;
}

export function usageDayKey(
  now: Date,
  timezone: string,
): string {
  return localDateString(now, timezone);
}

/** Next local midnight in `timezone`, as ISO. */
export function nextLocalMidnightIso(now: Date, timezone: string): string {
  const day = localDateString(now, timezone);
  const [y, m, d] = day.split('-').map(Number);
  // Probe forward until the local date changes, then snap to that instant.
  let t = now.getTime() + 60_000;
  const end = now.getTime() + 36 * 60 * 60 * 1000;
  while (t < end) {
    if (localDateString(new Date(t), timezone) !== day) {
      // Binary search the date flip to the minute.
      let lo = t - 60_000;
      let hi = t;
      while (hi - lo > 1000) {
        const mid = Math.floor((lo + hi) / 2);
        if (localDateString(new Date(mid), timezone) === day) lo = mid;
        else hi = mid;
      }
      return new Date(hi).toISOString();
    }
    t += 15 * 60_000;
  }
  void y;
  void m;
  void d;
  return new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
}

export async function resolveUsageTier(
  userId: string,
  userEmail?: string | null,
): Promise<UsageTier> {
  const ent = await getEntitlementForUser(userId, { userEmail });
  return ent.tier;
}

async function readUsed(
  userId: string,
  day: string,
  kind: UsageKind,
): Promise<number> {
  if (!mongoConfigured()) return 0;
  await connectMongo();
  const doc = await V2UsageCounterModel()
    .findOne({ user_id: userId, day, kind })
    .lean();
  return typeof doc?.used === 'number' ? doc.used : 0;
}

export async function persistLearnerTimezone(
  user: V2User,
  req: Request,
): Promise<V2User> {
  const tz = timezoneFromRequest(req);
  if (!tz || tz === user.timezone) return user;
  try {
    const { getAuthDb } = await import('@/lib/v2/auth/getAuthDb');
    const { updateV2UserDoc } = await import('@/lib/v2/auth/v2UserDoc');
    const db = await getAuthDb();
    await updateV2UserDoc(db, user.id, { timezone: tz });
    return { ...user, timezone: tz };
  } catch {
    return user;
  }
}

export async function checkUsageLimit(
  user: V2User,
  kind: UsageKind,
  now: Date = new Date(),
): Promise<LimitReachedBody | null> {
  const tz = learnerTz(user);
  const day = usageDayKey(now, tz);
  const tier = await resolveUsageTier(user.id, user.email);
  const limit = limitFor(tier, kind);
  const used = await readUsed(user.id, day, kind);
  if (used < limit) return null;
  return {
    code: 'LIMIT_REACHED',
    kind,
    resets_at: nextLocalMidnightIso(now, tz),
    used,
    limit,
    subscriber_limit: limitFor('subscriber', kind),
  };
}

export function limitReachedResponse(body: LimitReachedBody): NextResponse {
  return NextResponse.json(body, { status: 429 });
}

/** Call only after a successful model/speech reply. */
export async function recordUsageSuccess(
  user: V2User,
  kind: UsageKind,
  now: Date = new Date(),
): Promise<void> {
  if (!mongoConfigured()) return;
  await connectMongo();
  const tz = learnerTz(user);
  const day = usageDayKey(now, tz);
  await V2UsageCounterModel().updateOne(
    { user_id: user.id, day, kind },
    { $inc: { used: 1 }, $setOnInsert: { user_id: user.id, day, kind } },
    { upsert: true },
  );
}

export async function buildUsageSummary(
  user: V2User,
  now: Date = new Date(),
): Promise<UsageSummary> {
  const tz = learnerTz(user);
  const day = usageDayKey(now, tz);
  const tier = await resolveUsageTier(user.id, user.email);
  const resets_at = nextLocalMidnightIso(now, tz);
  const kinds = {} as Record<UsageKind, UsageKindSummary>;
  for (const kind of USAGE_KINDS) {
    const used = await readUsed(user.id, day, kind);
    const limit = limitFor(tier, kind);
    kinds[kind] = {
      used,
      limit,
      remaining: Math.max(0, limit - used),
      resets_at,
    };
  }
  return { tier, day, timezone: tz, kinds, limits: USAGE_LIMITS };
}

export async function guardPaidCall(
  user: V2User,
  req: Request,
  kind: UsageKind,
): Promise<{ user: V2User; blocked?: NextResponse }> {
  const next = await persistLearnerTimezone(user, req);
  const hit = await checkUsageLimit(next, kind);
  if (hit) return { user: next, blocked: limitReachedResponse(hit) };
  return { user: next };
}
