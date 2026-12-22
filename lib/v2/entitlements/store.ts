import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { isEntitlementActive } from '@a-z-talkie/shared';
import {
  V2EntitlementModel,
  type EntitlementPeriodType,
  type EntitlementPlatform,
  type EntitlementSource,
  type EntitlementStatus,
} from '@/lib/v2/mongo/entitlementModels';
import type { EntitlementPatch } from './applyEvent';
import { isPaywallVisible } from './paywallGate';

export const STREAK_PROMO_MIN_DAYS = 10;
export const STREAK_PROMO_GRANT_DAYS = 14;
export const STREAK_PROMO_PRODUCT_ID = 'streak_10_promo';

export type EntitlementView = {
  tier: 'free' | 'subscriber';
  active: boolean;
  status: EntitlementStatus;
  period_type: EntitlementPeriodType | null;
  source?: EntitlementSource;
  platform: EntitlementPlatform;
  product_id: string | null;
  expires_at: string | null;
  will_renew: boolean;
  billing_issue: boolean;
  paywall_visible: boolean;
};

function emptyView(paywallVisible: boolean): EntitlementView {
  return {
    tier: paywallVisible ? 'free' : 'subscriber',
    active: false,
    status: 'none',
    period_type: null,
    platform: 'unknown',
    product_id: null,
    expires_at: null,
    will_renew: false,
    billing_issue: false,
    paywall_visible: paywallVisible,
  };
}

export async function getEntitlementForUser(
  userId: string,
  opts?: { now?: Date; userEmail?: string | null } | Date,
): Promise<EntitlementView> {
  const now = opts instanceof Date ? opts : (opts?.now ?? new Date());
  const userEmail = opts instanceof Date ? undefined : opts?.userEmail;
  const paywall_visible = await isPaywallVisible({ userEmail, now });

  if (!mongoConfigured()) return emptyView(paywall_visible);
  await connectMongo();
  const doc = await V2EntitlementModel().findOne({ user_id: userId }).lean();
  if (!doc) return emptyView(paywall_visible);

  const expires_at = doc.expires_at
    ? new Date(doc.expires_at).toISOString()
    : null;
  const status = (doc.status as EntitlementStatus) ?? 'none';
  const active = isEntitlementActive({ status, expires_at }, now);

  // Soft-expire stale active rows when read (preserve period_type for trial-end prompt).
  if (doc.status === 'active' && !active) {
    await V2EntitlementModel().updateOne(
      { user_id: userId },
      { $set: { status: 'expired', will_renew: false } },
    );
  }

  return {
    tier: active || !paywall_visible ? 'subscriber' : 'free',
    active,
    status: active ? 'active' : status === 'active' ? 'expired' : status,
    period_type: (doc.period_type as EntitlementPeriodType | null) ?? null,
    source: doc.source as EntitlementSource | undefined,
    platform: (doc.platform as EntitlementPlatform) ?? 'unknown',
    product_id: doc.product_id ?? null,
    expires_at,
    will_renew: active ? Boolean(doc.will_renew) : false,
    billing_issue: active ? Boolean(doc.billing_issue) : false,
    paywall_visible,
  };
}

export async function upsertEntitlementPatch(
  patch: EntitlementPatch,
): Promise<void> {
  if (!mongoConfigured()) return;
  await connectMongo();

  if (patch.last_event_id) {
    const dup = await V2EntitlementModel()
      .findOne({ last_event_id: patch.last_event_id })
      .lean();
    if (dup) return;
  }

  const $set: Record<string, unknown> = {
    status: patch.status,
    source: patch.source,
    platform: patch.platform,
    expires_at: patch.expires_at,
    revenuecat_app_user_id: patch.revenuecat_app_user_id,
  };
  if (patch.period_type !== undefined) $set.period_type = patch.period_type;
  if (patch.product_id !== undefined) $set.product_id = patch.product_id;
  if (patch.will_renew !== undefined) $set.will_renew = patch.will_renew;
  if (patch.billing_issue !== undefined) $set.billing_issue = patch.billing_issue;
  if (patch.billing_issue_detected_at !== undefined) {
    $set.billing_issue_detected_at = patch.billing_issue_detected_at;
  }
  if (patch.promo_trial_granted_at !== undefined) {
    $set.promo_trial_granted_at = patch.promo_trial_granted_at;
  }
  if (patch.last_event_id !== undefined) $set.last_event_id = patch.last_event_id;
  if (patch.last_event_type !== undefined) $set.last_event_type = patch.last_event_type;

  await V2EntitlementModel().updateOne(
    { user_id: patch.user_id },
    { $set },
    { upsert: true },
  );
}

/** Web / promo grant — caller must authorize. */
export async function grantWebEntitlement(opts: {
  userId: string;
  productId?: string;
  expiresAt: Date;
  source?: EntitlementSource;
}): Promise<EntitlementView> {
  const source: EntitlementSource = opts.source ?? 'web';
  const platform: EntitlementPlatform = source === 'promo' ? 'promo' : 'web';
  const period_type: EntitlementPeriodType =
    source === 'promo' ? 'promo' : 'normal';
  await upsertEntitlementPatch({
    user_id: opts.userId,
    status: 'active',
    source,
    platform,
    period_type,
    product_id: opts.productId ?? 'talkie_web_premium',
    expires_at: opts.expiresAt,
    will_renew: false,
    billing_issue: false,
    billing_issue_detected_at: null,
    revenuecat_app_user_id: opts.userId,
    last_event_type: source === 'promo' ? 'PROMO_GRANT' : 'WEB_GRANT',
  });
  return getEntitlementForUser(opts.userId);
}

export type StreakPromoSnapshot = {
  status?: EntitlementStatus | string | null;
  source?: EntitlementSource | string | null;
  expires_at?: Date | string | null;
  promo_trial_granted_at?: Date | string | null;
} | null;

/** Pure decision helper for the 10-day streak +14d promo trial (O4 / Q2). */
export function shouldGrantStreakPromoTrial(opts: {
  streakCurrent: number;
  existing: StreakPromoSnapshot;
  now?: Date;
}): { grant: true; expiresAt: Date } | { grant: false; reason: string } {
  const now = opts.now ?? new Date();
  if (opts.streakCurrent < STREAK_PROMO_MIN_DAYS) {
    return { grant: false, reason: 'below_threshold' };
  }
  const existing = opts.existing;
  if (existing?.promo_trial_granted_at) {
    return { grant: false, reason: 'already_granted' };
  }
  const active = isEntitlementActive(
    existing
      ? {
          status: (existing.status as EntitlementStatus) ?? 'none',
          expires_at: existing.expires_at ?? null,
        }
      : null,
    now,
  );
  if (active && existing?.source !== 'promo') {
    return { grant: false, reason: 'active_paid' };
  }
  const baseMs =
    active && existing?.expires_at
      ? Math.max(now.getTime(), new Date(existing.expires_at).getTime())
      : now.getTime();
  const expiresAt = new Date(
    baseMs + STREAK_PROMO_GRANT_DAYS * 24 * 60 * 60 * 1000,
  );
  return { grant: true, expiresAt };
}

/**
 * Grant a one-time +14-day promo trial when a learner reaches a 10-day streak.
 * Never grants twice; never overwrites an active paid store/web subscription.
 */
export async function maybeGrantStreakPromoTrial(opts: {
  userId: string;
  streakCurrent: number;
  now?: Date;
}): Promise<{ granted: boolean; reason?: string }> {
  if (opts.streakCurrent < STREAK_PROMO_MIN_DAYS) {
    return { granted: false, reason: 'below_threshold' };
  }
  if (!mongoConfigured()) return { granted: false, reason: 'mongo_unavailable' };
  await connectMongo();
  const now = opts.now ?? new Date();
  const existing = await V2EntitlementModel()
    .findOne({ user_id: opts.userId })
    .lean();
  const decision = shouldGrantStreakPromoTrial({
    streakCurrent: opts.streakCurrent,
    existing: existing ?? null,
    now,
  });
  if (!decision.grant) {
    return { granted: false, reason: decision.reason };
  }
  await upsertEntitlementPatch({
    user_id: opts.userId,
    status: 'active',
    source: 'promo',
    platform: 'promo',
    period_type: 'trial',
    product_id: STREAK_PROMO_PRODUCT_ID,
    expires_at: decision.expiresAt,
    will_renew: false,
    billing_issue: false,
    billing_issue_detected_at: null,
    promo_trial_granted_at: now,
    revenuecat_app_user_id: opts.userId,
    last_event_type: 'STREAK_10_PROMO',
  });
  return { granted: true };
}
