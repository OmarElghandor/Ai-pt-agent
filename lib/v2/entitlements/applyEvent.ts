import type {
  EntitlementSource,
  EntitlementStatus,
} from '@/lib/v2/mongo/entitlementModels';

/** RevenueCat webhook event types we care about (subset). */
export const RC_ACTIVE_EVENTS = new Set([
  'INITIAL_PURCHASE',
  'RENEWAL',
  'UNCANCELLATION',
  'PRODUCT_CHANGE',
  'NON_RENEWING_PURCHASE',
]);

export const RC_EXPIRE_EVENTS = new Set([
  'EXPIRATION',
  'CANCELLATION', // still may have access until expires_at
]);

export type RevenueCatWebhookEvent = {
  id?: string;
  type?: string;
  app_user_id?: string;
  product_id?: string;
  store?: string;
  expiration_at_ms?: number | null;
  purchased_at_ms?: number | null;
  environment?: string;
};

export type EntitlementPatch = {
  user_id: string;
  status: EntitlementStatus;
  source: EntitlementSource;
  product_id?: string;
  expires_at: Date | null;
  revenuecat_app_user_id: string;
  last_event_id?: string;
  last_event_type?: string;
};

export function sourceFromStore(store: string | undefined): EntitlementSource {
  const s = (store ?? '').toUpperCase();
  if (s === 'APP_STORE' || s === 'MAC_APP_STORE') return 'app_store';
  if (s === 'PLAY_STORE') return 'play_store';
  if (s === 'STRIPE' || s === 'PROMOTIONAL') return 'web';
  return 'unknown';
}

/**
 * Map a RevenueCat event into an entitlement upsert patch.
 * Returns null when the payload has no app_user_id.
 */
export function entitlementPatchFromRevenueCat(
  event: RevenueCatWebhookEvent,
  now: Date = new Date(),
): EntitlementPatch | null {
  const appUserId = event.app_user_id?.trim();
  if (!appUserId) return null;

  const type = String(event.type ?? '');
  const expiresAt =
    typeof event.expiration_at_ms === 'number' && event.expiration_at_ms > 0
      ? new Date(event.expiration_at_ms)
      : null;

  let status: EntitlementStatus = 'none';
  if (RC_ACTIVE_EVENTS.has(type)) {
    status =
      expiresAt && expiresAt.getTime() <= now.getTime() ? 'expired' : 'active';
  } else if (type === 'EXPIRATION') {
    status = 'expired';
  } else if (type === 'CANCELLATION') {
    // Access until period end when expiry is still future.
    status =
      expiresAt && expiresAt.getTime() > now.getTime() ? 'active' : 'expired';
  } else if (expiresAt && expiresAt.getTime() > now.getTime()) {
    status = 'active';
  } else if (expiresAt) {
    status = 'expired';
  }

  return {
    user_id: appUserId,
    status,
    source: sourceFromStore(event.store),
    product_id: event.product_id,
    expires_at: expiresAt,
    revenuecat_app_user_id: appUserId,
    last_event_id: event.id,
    last_event_type: type || undefined,
  };
}
