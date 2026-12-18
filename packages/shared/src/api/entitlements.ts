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

/** GET /api/v2/entitlements */
export const EntitlementsResponseSchema = z
  .object({
    active: z.boolean(),
    status: EntitlementStatusSchema,
    source: EntitlementSourceSchema.optional(),
    product_id: z.string().nullable().optional(),
    expires_at: z.string().nullable().optional(),
    /** Display package label for the paywall (from store / config). */
    offer: z
      .object({
        product_id: z.string(),
        title_key: z.string().optional(),
        period: z.enum(['month', 'six_months', 'year']).optional(),
      })
      .nullable()
      .optional(),
  })
  .passthrough();

export type EntitlementsResponse = z.infer<typeof EntitlementsResponseSchema>;

/** Default App Store / Play product id (configure in RevenueCat + stores). */
export const DEFAULT_PREMIUM_PRODUCT_ID = 'talkie_premium_6m';
