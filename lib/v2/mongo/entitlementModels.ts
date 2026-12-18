/**
 * Subscription entitlements (20 §6 / B3).
 * One row per v2 user — source of truth for paywall access.
 */
import mongoose, {
  type InferSchemaType,
  type Model,
  Schema,
} from 'mongoose';

export const ENTITLEMENT_SOURCES = [
  'app_store',
  'play_store',
  'web',
  'promo',
  'unknown',
] as const;

export type EntitlementSource = (typeof ENTITLEMENT_SOURCES)[number];

export const ENTITLEMENT_STATUSES = [
  'active',
  'expired',
  'none',
] as const;

export type EntitlementStatus = (typeof ENTITLEMENT_STATUSES)[number];

const v2EntitlementSchema = new Schema(
  {
    user_id: { type: String, required: true, unique: true, index: true },
    status: {
      type: String,
      required: true,
      enum: ENTITLEMENT_STATUSES,
      default: 'none',
      index: true,
    },
    source: {
      type: String,
      required: true,
      enum: ENTITLEMENT_SOURCES,
      default: 'unknown',
    },
    product_id: { type: String, required: false },
    /** null = no expiry (promo / lifetime). */
    expires_at: { type: Date, required: false, default: null },
    /** RevenueCat app_user_id when linked (usually equals v2 user id). */
    revenuecat_app_user_id: { type: String, required: false, index: true },
    /** Last RevenueCat event id for idempotency. */
    last_event_id: { type: String, required: false },
    last_event_type: { type: String, required: false },
  },
  { timestamps: true, collection: 'v2_entitlements' },
);

export type V2EntitlementDoc = InferSchemaType<typeof v2EntitlementSchema> & {
  _id: mongoose.Types.ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
};

export function V2EntitlementModel(): Model<V2EntitlementDoc> {
  return (
    (mongoose.models.V2Entitlement as Model<V2EntitlementDoc>) ||
    mongoose.model<V2EntitlementDoc>('V2Entitlement', v2EntitlementSchema)
  );
}
