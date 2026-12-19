/**
 * Lookup-only image report for a Nour-led session topic.
 *   npx tsx --env-file=.env scripts/v2/session-topic-images.ts seasons
 */
import mongoose from 'mongoose';
import { reportTopicImages } from '../../lib/v2/session/images';
import { loadTopicMap } from '../../lib/v2/session/topicMap';

async function main() {
  const slug = process.argv[2]?.trim() || 'seasons';
  const map = loadTopicMap(slug, { fresh: true });
  const report = await reportTopicImages(map);
  console.log(
    `${slug}: ${report.with_image}/${report.total} words already have an image`,
  );
  for (const row of report.missing) {
    console.log(`  missing  ${row.tl}  ${row.key}`);
  }
  await mongoose.disconnect().catch(() => undefined);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
