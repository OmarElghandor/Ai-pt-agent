import type {
  EntitlementPeriodType,
  EntitlementPlatform,
  EntitlementSource,
  EntitlementStatus,
} from '@/lib/v2/mongo/entitlementModels';

/** RevenueCat webhook event types we handle (26-paywall §4). */
export const RC_ACTIVE_EVENTS = new Set([
  'INITIAL_PURCHASE',
  'RENEWAL',
  'UNCANCELLATION',
  'PRODUCT_CHANGE',
  'NON_RENEWING_PURCHASE',
]);

export const RC_EXPIRE_EVENTS = new Set([
  'EXPIRATION',
  'CANCELLATION', // keeps access until expires_at unless refunded
]);

export type RevenueCatWebhookEvent = {
  id?: string;
  type?: string;
  app_user_id?: string;
  product_id?: string;
  store?: string;
  period_type?: string;
  cancel_reason?: string;
  expiration_reason?: string;
  expiration_at_ms?: number | null;
  grace_period_expiration_at_ms?: number | null;
  purchased_at_ms?: number | null;
  environment?: string;
};

export type EntitlementPatch = {
  user_id: string;
  status: EntitlementStatus;
  source: EntitlementSource;
  platform: EntitlementPlatform;
  /** undefined = keep existing value in DB (e.g. EXPIRATION preserves 'trial'). */
  period_type?: EntitlementPeriodType | null;
  product_id?: string;
  expires_at: Date | null;
  will_renew?: boolean;
  billing_issue?: boolean;
  billing_issue_detected_at?: Date | null;
  promo_trial_granted_at?: Date | null;
  revenuecat_app_user_id: string;
  last_event_id?: string;
  last_event_type?: string;
};

export function sourceFromStore(store: string | undefined): EntitlementSource {
  const s = (store ?? '').toUpperCase();
  if (s === 'APP_STORE' || s === 'MAC_APP_STORE') return 'app_store';
  if (s === 'PLAY_STORE') return 'play_store';
  if (s === 'STRIPE') return 'web';
  if (s === 'PROMOTIONAL') return 'promo';
  return 'unknown';
}

export function platformFromStore(
  store: string | undefined,
): EntitlementPlatform {
  const s = (store ?? '').toUpperCase();
  if (s === 'APP_STORE' || s === 'MAC_APP_STORE') return 'ios';
  if (s === 'PLAY_STORE') return 'android';
  if (s === 'STRIPE') return 'web';
  if (s === 'PROMOTIONAL') return 'promo';
  return 'unknown';
}

export function periodTypeFromRevenueCat(
  raw: string | undefined,
): EntitlementPeriodType | undefined {
  const p = (raw ?? '').toUpperCase();
  if (p === 'TRIAL') return 'trial';
  if (p === 'INTRO') return 'intro';
  if (p === 'PROMOTIONAL') return 'promo';
  if (p === 'NORMAL') return 'normal';
  return undefined;
}

function msToDate(ms: number | null | undefined): Date | null {
  return typeof ms === 'number' && ms > 0 ? new Date(ms) : null;
}

/**
 * Map a RevenueCat webhook event into an entitlement upsert patch.
 * Returns null for TEST events or payloads without app_user_id.
 */
export function entitlementPatchFromRevenueCat(
  event: RevenueCatWebhookEvent,
  now: Date = new Date(),
): EntitlementPatch | null {
  const type = String(event.type ?? '').toUpperCase();
  if (type === 'TEST') return null;

  const appUserId = event.app_user_id?.trim();
  if (!appUserId) return null;

  const expiresAt = msToDate(event.expiration_at_ms);
  const graceExp = msToDate(event.grace_period_expiration_at_ms) ?? expiresAt;
  const source = sourceFromStore(event.store);
  const platform = platformFromStore(event.store);
  const mappedPeriod = periodTypeFromRevenueCat(event.period_type);

  const base = {
    user_id: appUserId,
    source,
    platform,
    product_id: event.product_id,
    revenuecat_app_user_id: appUserId,
    last_event_id: event.id,
    last_event_type: type || undefined,
  };

  if (type === 'NON_RENEWING_PURCHASE') {
    const status: EntitlementStatus =
      expiresAt && expiresAt.getTime() <= now.getTime() ? 'expired' : 'active';
    return {
      ...base,
      status,
      period_type: mappedPeriod ?? 'normal',
      expires_at: expiresAt,
      will_renew: false,
      billing_issue: false,
      billing_issue_detected_at: null,
    };
  }

  if (RC_ACTIVE_EVENTS.has(type)) {
    const status: EntitlementStatus =
      expiresAt && expiresAt.getTime() <= now.getTime() ? 'expired' : 'active';
    return {
      ...base,
      status,
      period_type: mappedPeriod ?? (type === 'RENEWAL' ? 'normal' : undefined),
      expires_at: expiresAt,
      will_renew: status === 'active',
      billing_issue: false,
      billing_issue_detected_at: null,
    };
  }

  if (type === 'CANCELLATION') {
    const isRefund =
      String(event.cancel_reason ?? '').toUpperCase() === 'CUSTOMER_SUPPORT';
    if (isRefund) {
      return {
        ...base,
        status: 'expired',
        period_type: mappedPeriod,
        expires_at: now,
        will_renew: false,
        billing_issue: false,
        billing_issue_detected_at: null,
      };
    }
    const status: EntitlementStatus =
      expiresAt && expiresAt.getTime() > now.getTime() ? 'active' : 'expired';
    return {
      ...base,
      status,
      period_type: mappedPeriod,
      expires_at: expiresAt,
      will_renew: false,
    };
  }

  if (type === 'BILLING_ISSUE') {
    const status: EntitlementStatus =
      !graceExp || graceExp.getTime() > now.getTime() ? 'active' : 'expired';
    return {
      ...base,
      status,
      period_type: mappedPeriod,
      expires_at: graceExp,
      billing_issue: true,
      billing_issue_detected_at: now,
    };
  }

  if (type === 'EXPIRATION') {
    return {
      ...base,
      status: 'expired',
      period_type: mappedPeriod,
      expires_at: expiresAt,
      will_renew: false,
      billing_issue: false,
      billing_issue_detected_at: null,
    };
  }

  // Unknown event type — infer conservatively from expiry.
  const status: EntitlementStatus =
    expiresAt && expiresAt.getTime() > now.getTime()
      ? 'active'
      : expiresAt
        ? 'expired'
        : 'none';
  return {
    ...base,
    status,
    period_type: mappedPeriod,
    expires_at: expiresAt,
  };
}
