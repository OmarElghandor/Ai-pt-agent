/**
 * Migrate v2_images docs that still use /api/v2/dev/local-images/… to Cloudinary.
 * Dry-run by default; pass --apply to write. Requires CLOUDINARY_URL for --apply.
 *
 *   npx tsx --env-file=.env scripts/v2/migrate-local-image-urls.ts
 *   npx tsx --env-file=.env scripts/v2/migrate-local-image-urls.ts --apply
 *
 * Also cancels leftover work-deck word-image jobs (custom_deck / official work deck).
 */
import { readFileSync } from 'node:fs';
import { connectMongo, mongoConfigured } from '../../lib/mongo';
import { V2ImageModel, V2JobModel } from '../../lib/v2/mongo/models';
import { denormalizeReadyImage } from '../../lib/v2/images/rehydrate';
import {
  cloudinaryConfigured,
  isLocalImageUrl,
  resolveLocalPathFromUrl,
  uploadImage,
} from '../../lib/v2/images/storage';

const WORK_LESSON_ID = 'official.6b0b3d84586d5ebf79e93772';
const CANCEL_REASON = 'cancelled: work deck uses sentence images';

function hasFlag(name: string): boolean {
  return process.argv.includes(name);
}

async function cancelWorkDeckWordJobs(): Promise<{
  matched: number;
  modified: number;
}> {
  const filter = {
    kind: 'image',
    status: { $in: ['queued', 'running'] },
    'input.source': 'custom_deck',
    lesson_id: WORK_LESSON_ID,
  };
  const res = await V2JobModel().updateMany(filter, {
    $set: {
      status: 'skipped',
      finished_at: new Date(),
      error: CANCEL_REASON,
      output: { skipped: true, reason: CANCEL_REASON },
    },
    $unset: { worker_id: 1, lease_expires_at: 1 },
  });
  return {
    matched: res.matchedCount ?? 0,
    modified: res.modifiedCount ?? 0,
  };
}

async function main() {
  const apply = hasFlag('--apply');

  if (!mongoConfigured()) {
    console.error('MongoDB not configured');
    process.exit(1);
  }
  if (apply && !cloudinaryConfigured()) {
    console.error('CLOUDINARY_URL required for --apply');
    process.exit(1);
  }

  await connectMongo();

  const docs = await V2ImageModel()
    .find({ url: { $regex: '^/api/v2/dev/local-images/' } })
    .select({ key: 1, kind: 1, status: 1, url: 1 })
    .lean();

  const wouldMigrate: string[] = [];
  const skippedMissing: string[] = [];
  const migrated: string[] = [];

  for (const d of docs) {
    const key = String(d.key);
    const url = String(d.url ?? '');
    if (!isLocalImageUrl(url)) continue;
    const localPath = resolveLocalPathFromUrl(url);
    if (!localPath) {
      skippedMissing.push(key);
      console.log(`skip missing file: ${key} (${url})`);
      continue;
    }
    wouldMigrate.push(key);
    if (!apply) {
      console.log(`dry-run would migrate: ${key} ← ${localPath}`);
      continue;
    }
    const buffer = readFileSync(localPath);
    const uploaded = await uploadImage({ key, buffer });
    await V2ImageModel().updateOne(
      { key },
      {
        $set: {
          url: uploaded.url,
          public_id: uploaded.public_id,
          cloudinary_version: uploaded.version,
        },
      },
    );
    await denormalizeReadyImage({ key, url: uploaded.url });
    migrated.push(key);
    console.log(`migrated: ${key} → ${uploaded.url}`);
  }

  const cancelled = apply
    ? await cancelWorkDeckWordJobs()
    : { matched: 0, modified: 0 };

  if (!apply) {
    const pendingWord = await V2JobModel().countDocuments({
      kind: 'image',
      status: { $in: ['queued', 'running'] },
      'input.source': 'custom_deck',
      lesson_id: WORK_LESSON_ID,
    });
    console.log(
      JSON.stringify(
        {
          mode: 'dry-run',
          hint: 'pass --apply to write',
          local_docs: docs.length,
          would_migrate: wouldMigrate.length,
          would_migrate_keys: wouldMigrate,
          skipped_missing: skippedMissing.length,
          skipped_missing_keys: skippedMissing,
          pending_word_jobs: pendingWord,
        },
        null,
        2,
      ),
    );
  } else {
    console.log(
      JSON.stringify(
        {
          mode: 'apply',
          migrated: migrated.length,
          migrated_keys: migrated,
          skipped_missing: skippedMissing.length,
          skipped_missing_keys: skippedMissing,
          cancelled_word_jobs: cancelled,
        },
        null,
        2,
      ),
    );
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
