import { z } from 'zod';

export const EntitlementSourceSchema = z.enum([
  'app_store',
  'play_store',
  'web',
  'promo',
  'unknown',
]);

export const EntitlementStatusSchema = z.enum([
  'active',
  'expired',
  'none',
]);

export const EntitlementPeriodTypeSchema = z.enum([
  'trial',
  'normal',
  'intro',
  'promo',
]);

export const EntitlementPlatformSchema = z.enum([
  'ios',
  'android',
  'web',
  'promo',
  'unknown',
]);

export const EntitlementTierSchema = z.enum(['free', 'subscriber']);

/** GET /api/v2/entitlements */
export const EntitlementsResponseSchema = z
  .object({
    tier: EntitlementTierSchema.optional(),
    active: z.boolean(),
    status: EntitlementStatusSchema,
    period_type: EntitlementPeriodTypeSchema.nullable().optional(),
    source: EntitlementSourceSchema.optional(),
    platform: EntitlementPlatformSchema.nullable().optional(),
    product_id: z.string().nullable().optional(),
    expires_at: z.string().nullable().optional(),
    will_renew: z.boolean().optional(),
    billing_issue: z.boolean().optional(),
    paywall_visible: z.boolean().optional(),
    /** Optional legacy offer metadata (kept additive for older app builds). */
    offer: z
      .object({
        product_id: z.string(),
        title_key: z.string().optional(),
        period: z
          .enum(['week', 'month', 'three_months', 'six_months', 'year'])
          .optional(),
      })
      .nullable()
      .optional(),
  })
  .passthrough();

export type EntitlementsResponse = z.infer<typeof EntitlementsResponseSchema>;
export type EntitlementPeriodType = z.infer<typeof EntitlementPeriodTypeSchema>;
export type EntitlementPlatform = z.infer<typeof EntitlementPlatformSchema>;
export type EntitlementTier = z.infer<typeof EntitlementTierSchema>;

/** RevenueCat entitlement & offering identifiers (plans come from store config). */
export const PREMIUM_ENTITLEMENT_ID = 'premium';
export const DEFAULT_OFFERING_ID = 'default';
