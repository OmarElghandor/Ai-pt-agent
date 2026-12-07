/**
 * Cancel (skip) queued/running word-image jobs for the work official deck.
 * Does not delete v2_images.
 *
 *   npx tsx --env-file=.env scripts/v2/cancel-work-deck-word-image-jobs.ts
 */
import { connectMongo, mongoConfigured } from '../../lib/mongo';
import { V2JobModel } from '../../lib/v2/mongo/models';

const LESSON_ID = 'official.6b0b3d84586d5ebf79e93772';
const REASON = 'cancelled: work deck uses sentence images';

async function main() {
  if (!mongoConfigured()) {
    console.error('MongoDB not configured');
    process.exit(1);
  }
  await connectMongo();

  const filter = {
    kind: 'image',
    status: { $in: ['queued', 'running'] },
    'input.source': 'custom_deck',
    lesson_id: LESSON_ID,
  };

  const before = await V2JobModel().countDocuments(filter);
  const res = await V2JobModel().updateMany(filter, {
    $set: {
      status: 'skipped',
      finished_at: new Date(),
      error: REASON,
      output: { skipped: true, reason: REASON },
    },
    $unset: { worker_id: 1, lease_expires_at: 1 },
  });

  console.log(
    JSON.stringify(
      {
        matched_before: before,
        matched: res.matchedCount,
        modified: res.modifiedCount,
        lesson_id: LESSON_ID,
        reason: REASON,
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
