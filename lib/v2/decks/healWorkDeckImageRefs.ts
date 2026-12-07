/**
 * Heal style anchors (and character sheets if needed) before work-deck
 * sentence image enqueue — local/loopback Cloudinary refs are unusable in prod.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  generateCharacterSheet,
  generateStyleAnchor,
} from '@/lib/v2/images/generateOne';
import {
  STYLE_ANCHOR_KEY,
  STYLE_ANCHOR_OBJECT_KEY,
  characterImageKey,
} from '@/lib/v2/images/keys';
import { uploadImage, urlUnusableAsRef } from '@/lib/v2/images/storage';
import { V2ImageModel } from '@/lib/v2/mongo/models';

export type HealWorkDeckRefsResult = {
  style_anchor: 'ok' | 'healed' | 'failed' | 'skipped';
  style_anchor_object: 'ok' | 'healed' | 'failed' | 'skipped';
  characters: Array<{ id: string; result: 'ok' | 'healed' | 'failed' }>;
  errors: string[];
};

async function needsHeal(key: string): Promise<boolean> {
  await connectMongo();
  const doc = await V2ImageModel()
    .findOne({ key })
    .select({ url: 1, status: 1 })
    .lean();
  if (!doc?.url) return true;
  return urlUnusableAsRef(String(doc.url));
}

async function uploadObjectStyleAnchorFromDisk(): Promise<boolean> {
  const localPath = path.join(
    process.cwd(),
    'content/v2/assets/style-anchor-object.png',
  );
  if (!existsSync(localPath)) return false;

  const buffer = readFileSync(localPath);
  const uploaded = await uploadImage({
    key: STYLE_ANCHOR_OBJECT_KEY,
    buffer,
  });
  await V2ImageModel().findOneAndUpdate(
    { key: STYLE_ANCHOR_OBJECT_KEY },
    {
      $set: {
        status: 'ready',
        url: uploaded.url,
        public_id: uploaded.public_id,
        cloudinary_version: uploaded.version,
        kind: 'style_anchor',
        type: 'object',
        reason: null,
        prompt: 'object style anchor (local style-anchor-object.png)',
        spec: {
          type: 'object',
          subject: 'orange juice bottle style anchor',
        },
      },
      $setOnInsert: {
        key: STYLE_ANCHOR_OBJECT_KEY,
        cost_usd: 0,
        attempts: [],
        version: 1,
        used_by: [],
      },
      $unset: { generating_started_at: 1 },
    },
    { upsert: true },
  );
  return true;
}

/**
 * Ensure scene + object style anchors are usable as refs.
 * Character sheets only when `characterIds` is non-empty (sentence jobs use []).
 */
export async function healWorkDeckImageRefs(opts?: {
  characterIds?: string[];
}): Promise<HealWorkDeckRefsResult> {
  const result: HealWorkDeckRefsResult = {
    style_anchor: 'skipped',
    style_anchor_object: 'skipped',
    characters: [],
    errors: [],
  };
  if (!mongoConfigured()) {
    result.errors.push('mongo not configured');
    return result;
  }

  // Scene style anchor — no committed asset; generate once if needed.
  try {
    if (await needsHeal(STYLE_ANCHOR_KEY)) {
      const gen = await generateStyleAnchor();
      const usable =
        gen.doc?.url &&
        !urlUnusableAsRef(String(gen.doc.url)) &&
        (gen.doc.status === 'ready' || gen.doc.status === 'flagged');
      if (usable || gen.skipped) {
        result.style_anchor = gen.skipped ? 'ok' : 'healed';
      } else {
        result.style_anchor = 'failed';
        result.errors.push(
          `style_anchor: ${gen.reason ?? gen.doc?.status ?? 'failed'}`,
        );
      }
    } else {
      result.style_anchor = 'ok';
    }
  } catch (err) {
    result.style_anchor = 'failed';
    result.errors.push(
      `style_anchor: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  // Object style anchor — re-upload from bundled PNG when needed.
  try {
    if (await needsHeal(STYLE_ANCHOR_OBJECT_KEY)) {
      const uploaded = await uploadObjectStyleAnchorFromDisk();
      if (uploaded) result.style_anchor_object = 'healed';
      else {
        result.style_anchor_object = 'failed';
        result.errors.push(
          'style_anchor_object: bundled PNG missing or upload failed',
        );
      }
    } else {
      result.style_anchor_object = 'ok';
    }
  } catch (err) {
    result.style_anchor_object = 'failed';
    result.errors.push(
      `style_anchor_object: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const characterIds = opts?.characterIds ?? [];
  for (const id of characterIds) {
    const key = characterImageKey(id);
    try {
      if (await needsHeal(key)) {
        const gen = await generateCharacterSheet(id);
        const usable =
          gen.doc?.url &&
          !urlUnusableAsRef(String(gen.doc.url)) &&
          (gen.doc.status === 'ready' || gen.doc.status === 'flagged');
        if (usable || gen.skipped) {
          result.characters.push({
            id,
            result: gen.skipped ? 'ok' : 'healed',
          });
        } else {
          result.characters.push({ id, result: 'failed' });
          result.errors.push(
            `character ${id}: ${gen.reason ?? gen.doc?.status ?? 'failed'}`,
          );
        }
      } else {
        result.characters.push({ id, result: 'ok' });
      }
    } catch (err) {
      result.characters.push({ id, result: 'failed' });
      result.errors.push(
        `character ${id}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  return result;
}
