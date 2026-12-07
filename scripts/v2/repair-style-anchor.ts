/**
 * Upload local data/v2-images/style_anchor.png to Cloudinary and mark
 * style_anchor ready. No OpenAI / image generation.
 *
 *   npx tsx --env-file=.env scripts/v2/repair-style-anchor.ts
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { connectMongo, mongoConfigured } from '../../lib/mongo';
import { V2ImageModel } from '../../lib/v2/mongo/models';
import { STYLE_ANCHOR_KEY } from '../../lib/v2/images/keys';
import {
  cloudinaryConfigured,
  uploadImage,
} from '../../lib/v2/images/storage';

async function main() {
  const localPath = path.join(
    process.cwd(),
    'data',
    'v2-images',
    'style_anchor.png',
  );
  if (!existsSync(localPath)) {
    console.error('Missing', localPath);
    process.exit(1);
  }
  if (!mongoConfigured()) {
    console.error('MongoDB not configured');
    process.exit(1);
  }
  if (!cloudinaryConfigured()) {
    console.error('CLOUDINARY_URL required for production-usable anchor URL');
    process.exit(1);
  }

  await connectMongo();
  const before = await V2ImageModel()
    .findOne({ key: STYLE_ANCHOR_KEY })
    .select({ status: 1, url: 1, reason: 1 })
    .lean();
  console.log('before', {
    status: before?.status,
    url: before?.url,
    reason: before?.reason,
  });

  const buffer = readFileSync(localPath);
  const uploaded = await uploadImage({ key: STYLE_ANCHOR_KEY, buffer });

  await V2ImageModel().findOneAndUpdate(
    { key: STYLE_ANCHOR_KEY },
    {
      $set: {
        status: 'ready',
        url: uploaded.url,
        public_id: uploaded.public_id,
        cloudinary_version: uploaded.version,
        kind: 'style_anchor',
        type: 'scene',
        reason: null,
        prompt: 'scene style anchor (repaired from local style_anchor.png)',
      },
      $setOnInsert: {
        key: STYLE_ANCHOR_KEY,
        cost_usd: 0,
        attempts: [],
        version: 1,
        used_by: [],
      },
      $unset: { generating_started_at: 1 },
    },
    { upsert: true },
  );

  const after = await V2ImageModel()
    .findOne({ key: STYLE_ANCHOR_KEY })
    .select({ status: 1, url: 1, reason: 1, public_id: 1 })
    .lean();
  console.log('after', after);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
