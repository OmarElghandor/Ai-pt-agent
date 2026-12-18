import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { isEntitlementActive } from '@a-z-talkie/shared';
import {
  V2EntitlementModel,
  type EntitlementSource,
  type EntitlementStatus,
} from '@/lib/v2/mongo/entitlementModels';
import type { EntitlementPatch } from './applyEvent';
import { DEFAULT_PREMIUM_PRODUCT_ID } from '@a-z-talkie/shared';

export type EntitlementView = {
  active: boolean;
  status: EntitlementStatus;
  source?: EntitlementSource;
  product_id: string | null;
  expires_at: string | null;
  offer: {
    product_id: string;
    title_key: string;
    period: 'six_months';
  };
};

function emptyView(): EntitlementView {
  return {
    active: false,
    status: 'none',
    product_id: null,
    expires_at: null,
    offer: {
      product_id: DEFAULT_PREMIUM_PRODUCT_ID,
      title_key: 'paywall.offerSixMonths',
      period: 'six_months',
    },
  };
}

export async function getEntitlementForUser(
  userId: string,
  now: Date = new Date(),
): Promise<EntitlementView> {
  if (!mongoConfigured()) return emptyView();
  await connectMongo();
  const doc = await V2EntitlementModel().findOne({ user_id: userId }).lean();
  if (!doc) return emptyView();

  const expires_at = doc.expires_at
    ? new Date(doc.expires_at).toISOString()
    : null;
  const status = (doc.status as EntitlementStatus) ?? 'none';
  const active = isEntitlementActive({ status, expires_at }, now);

  // Soft-expire stale active rows when read.
  if (doc.status === 'active' && !active) {
    await V2EntitlementModel().updateOne(
      { user_id: userId },
      { $set: { status: 'expired' } },
    );
  }

  return {
    active,
    status: active ? 'active' : status === 'active' ? 'expired' : status,
    source: doc.source as EntitlementSource | undefined,
    product_id: doc.product_id ?? null,
    expires_at,
    offer: emptyView().offer,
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

  await V2EntitlementModel().updateOne(
    { user_id: patch.user_id },
    {
      $set: {
        status: patch.status,
        source: patch.source,
        product_id: patch.product_id,
        expires_at: patch.expires_at,
        revenuecat_app_user_id: patch.revenuecat_app_user_id,
        last_event_id: patch.last_event_id,
        last_event_type: patch.last_event_type,
      },
    },
    { upsert: true },
  );
}

/** Web / promo grant (InstaPay etc.) — caller must authorize. */
export async function grantWebEntitlement(opts: {
  userId: string;
  productId?: string;
  expiresAt: Date;
  source?: EntitlementSource;
}): Promise<EntitlementView> {
  await upsertEntitlementPatch({
    user_id: opts.userId,
    status: 'active',
    source: opts.source ?? 'web',
    product_id: opts.productId ?? DEFAULT_PREMIUM_PRODUCT_ID,
    expires_at: opts.expiresAt,
    revenuecat_app_user_id: opts.userId,
    last_event_type: 'WEB_GRANT',
  });
  return getEntitlementForUser(opts.userId);
}
