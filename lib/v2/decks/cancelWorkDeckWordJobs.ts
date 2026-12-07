/**
 * Cancel leftover custom_deck (word-image) jobs for the work official deck.
 * Does not delete v2_images — sentence images are the source of truth.
 */
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2JobModel } from '@/lib/v2/mongo/models';

const REASON = 'cancelled: work deck uses sentence images';

export async function cancelWorkDeckWordImageJobs(
  deckId: string,
): Promise<{ matched: number; modified: number }> {
  if (!mongoConfigured() || !deckId) {
    return { matched: 0, modified: 0 };
  }
  await connectMongo();
  const lesson_id = `official.${deckId}`;
  const filter = {
    kind: 'image' as const,
    status: { $in: ['queued', 'running'] as const },
    'input.source': 'custom_deck',
    lesson_id,
  };
  const res = await V2JobModel().updateMany(filter, {
    $set: {
      status: 'skipped',
      finished_at: new Date(),
      error: REASON,
      output: { skipped: true, reason: REASON },
    },
    $unset: { worker_id: 1, lease_expires_at: 1 },
  });
  return {
    matched: res.matchedCount ?? 0,
    modified: res.modifiedCount ?? 0,
  };
}
