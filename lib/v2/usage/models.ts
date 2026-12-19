import mongoose, {
  type InferSchemaType,
  type Model,
  Schema,
} from 'mongoose';
import { USAGE_KINDS } from './config';

const v2UsageCounterSchema = new Schema(
  {
    user_id: { type: String, required: true, index: true },
    day: { type: String, required: true },
    kind: { type: String, required: true, enum: USAGE_KINDS },
    used: { type: Number, required: true, default: 0 },
  },
  { timestamps: true, collection: 'v2_usage_counters' },
);

v2UsageCounterSchema.index({ user_id: 1, day: 1, kind: 1 }, { unique: true });

export type V2UsageCounterDoc = InferSchemaType<typeof v2UsageCounterSchema> & {
  _id: mongoose.Types.ObjectId;
};

export function V2UsageCounterModel(): Model<V2UsageCounterDoc> {
  return (
    (mongoose.models.V2UsageCounter as Model<V2UsageCounterDoc>) ||
    mongoose.model<V2UsageCounterDoc>('V2UsageCounter', v2UsageCounterSchema)
  );
}
