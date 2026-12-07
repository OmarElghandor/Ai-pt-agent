/**
 * Cancel (skip) queued/running word-image jobs for the work official deck.
 * Does not delete v2_images.
 *
 *   npx tsx --env-file=.env scripts/v2/cancel-work-deck-word-image-jobs.ts
 *   npx tsx --env-file=.env scripts/v2/cancel-work-deck-word-image-jobs.ts <deckId>
 */
import { connectMongo, mongoConfigured } from '../../lib/mongo';
import { cancelWorkDeckWordImageJobs } from '../../lib/v2/decks/cancelWorkDeckWordJobs';
import { findWorkDeckId } from '../../lib/v2/decks/sentenceImages';

async function main() {
  if (!mongoConfigured()) {
    console.error('MongoDB not configured');
    process.exit(1);
  }
  await connectMongo();

  const argId = process.argv[2]?.trim();
  const deckId = argId || (await findWorkDeckId());
  if (!deckId) {
    console.error('Work deck not found');
    process.exit(1);
  }

  const result = await cancelWorkDeckWordImageJobs(deckId);
  console.log(
    JSON.stringify(
      {
        ...result,
        lesson_id: `official.${deckId}`,
        reason: 'cancelled: work deck uses sentence images',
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
