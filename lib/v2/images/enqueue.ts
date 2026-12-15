import mongoose from 'mongoose';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { hardDep } from '@/lib/v2/generation/batches/deps';
import { lessonIdFor } from '@/lib/v2/generation/lesson/graph';
import { sizeForRatio } from '@/lib/v2/generation/images/templates';
import { V2ImageModel, V2JobModel } from '@/lib/v2/mongo/models';
import { buildImageManifest, type ManifestEntry } from './manifest';
import { estimateImageCostUsd } from './pricing';
import { qualityForImageType } from './qualityTiers';
import type { ImageAspect } from './cloudinaryUrl';
import type { V2ImageStatus } from './types';
import { loadLessonAndStoryForImages } from './loadLesson';
import { resolveImageScene } from './resolveScene';

const IMAGE_JOB_KINDS = ['image_specs', 'image'] as const;

const NEED_GENERATE: ReadonlySet<V2ImageStatus | 'missing'> = new Set([
  'missing',
  'queued',
  'failed',
  'flagged',
  'blocked',
]);

/** Same window as claimImageLock stale reset. */
const STALE_GENERATING_MS = 10 * 60 * 1000;

export type ImageJobInput = {
  key: string;
  item_id: string | null;
  manifest_source: ManifestEntry['source'];
  aspect: ImageAspect;
  force: boolean;
  quality?: 'low' | 'medium' | 'high';
};

export type EnqueueLessonImagesResult = {
  day: number;
  target_lang: string;
  lesson_id: string;
  version: number;
  missingCount: number;
  estimateUsd: number;
  imageSpecsJobId: string;
  jobIds: string[];
  keys: string[];
  reused: number;
  blocked: number;
  generated_planned: number;
  capped?: boolean;
  needs_confirm_over_cap?: boolean;
};

export function lessonImageDailyLimit(): number {
  const n = Number(process.env.LESSON_IMAGE_DAILY_LIMIT);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 80;
}

/** Lesson/library content images touched today (excludes deck: used_by). */
export async function countLessonImagesGeneratedToday(): Promise<number> {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  return V2ImageModel().countDocuments({
    updatedAt: { $gte: start },
    status: { $in: ['ready', 'flagged', 'generating', 'queued'] },
    kind: 'content',
    used_by: { $not: { $elemMatch: { $regex: /^deck:/ } } },
  });
}

function estimateForEntry(entry: ManifestEntry): number {
  const size = sizeForRatio(entry.aspect === '4:3' ? '4:3' : entry.aspect);
  // Word keys are usually object/action; phrases/scenes use medium via aspect/source.
  const quality =
    entry.source === 'word' || entry.aspect === '1:1'
      ? qualityForImageType('object')
      : qualityForImageType('scene');
  return estimateImageCostUsd({ size, quality });
}

async function markQueued(
  keys: string[],
  opts?: { clearUrl?: boolean },
): Promise<void> {
  if (!keys.length) return;
  const Model = V2ImageModel();
  const clearUrl = Boolean(opts?.clearUrl);
  await Promise.all(
    keys.map((key) =>
      Model.findOneAndUpdate(
        { key },
        {
          $set: { status: 'queued' as const, reason: null },
          ...(clearUrl
            ? {
                $unset: {
                  url: 1,
                  public_id: 1,
                  cloudinary_version: 1,
                },
              }
            : {}),
          $setOnInsert: {
            key,
            kind: 'content',
            cost_usd: 0,
            attempts: [],
            version: 1,
            used_by: [],
          },
        },
        { upsert: true },
      ),
    ),
  );
}

async function reclaimStaleGenerating(): Promise<number> {
  const Model = V2ImageModel();
  const staleBefore = new Date(Date.now() - STALE_GENERATING_MS);
  const res = await Model.updateMany(
    {
      status: 'generating',
      generating_started_at: { $lt: staleBefore },
    },
    {
      $set: {
        status: 'failed',
        reason: 'stale generating reset',
      },
      $unset: { generating_started_at: 1 },
    },
  );
  return res.modifiedCount ?? 0;
}

/** Unlock any-age generating locks for keys we are about to enqueue. */
async function reclaimGeneratingForKeys(keys: string[]): Promise<number> {
  if (!keys.length) return 0;
  const Model = V2ImageModel();
  const res = await Model.updateMany(
    { key: { $in: keys }, status: 'generating' },
    {
      $set: {
        status: 'failed',
        reason: 'reclaimed for enqueue',
      },
      $unset: { generating_started_at: 1 },
    },
  );
  return res.modifiedCount ?? 0;
}

/**
 * Enqueue soft `image_specs` + one `image` job per key for a lesson.
 * Does not touch text DAG jobs.
 */
export async function enqueueLessonImages(opts: {
  day: number;
  targetLang?: string;
  /** Only these keys (regenerate). Default: all missing-like keys. */
  keys?: string[];
  /** Reclaim ready / generating images. */
  force?: boolean;
  /** Admin confirmed past the daily lesson image cap. */
  confirmOverCap?: boolean;
  /** Bulk batch id (24). */
  batchId?: string;
  /** Hard-depend image_specs on assemble when part of a lesson batch graph. */
  assembleJobId?: string;
  /**
   * When true (batch start before assemble exists), create placeholder image
   * jobs that will be wired after assemble — not used; prefer enqueueAfterAssemble.
   */
}): Promise<EnqueueLessonImagesResult> {
  if (!mongoConfigured()) throw new Error('MongoDB not configured');
  await connectMongo();

  const day = opts.day;
  const force = Boolean(opts.force);
  const { lesson, story } = await loadLessonAndStoryForImages(day);
  if (!lesson && !story) {
    throw new Error(`no lesson/story for day ${day}`);
  }

  const target_lang =
    opts.targetLang ?? story?.target_lang ?? lesson?.target_lang ?? 'pt-PT';
  const version = lesson?.version ?? 1;
  const lesson_id = lessonIdFor(day, target_lang);
  const pack = lesson?.pack ?? ({ items: [], pages: [], lesson: {} } as never);

  const manifest = buildImageManifest({
    pack,
    story,
    day,
    targetLang: target_lang,
  });
  const byKey = new Map(manifest.map((e) => [e.key, e]));

  const stale = await reclaimStaleGenerating();
  if (stale > 0) {
    console.info(`[v2-images] reclaimed ${stale} stale generating keys`);
  }

  if (!opts.keys?.length) {
    const unlocked = await reclaimGeneratingForKeys(manifest.map((e) => e.key));
    if (unlocked > 0) {
      console.info(`[v2-images] unlocked ${unlocked} generating keys for bulk`);
    }
  }

  let reused = 0;
  let blocked = 0;
  let entries: ManifestEntry[];
  if (opts.keys?.length) {
    entries = [];
    for (const key of opts.keys) {
      const entry = byKey.get(key);
      if (!entry) {
        throw new Error(`key not in day ${day} manifest: ${key}`);
      }
      entries.push(entry);
    }
  } else {
    const docs = await V2ImageModel()
      .find({ key: { $in: manifest.map((e) => e.key) } })
      .select({ key: 1, status: 1, reason: 1 })
      .lean();
    const statusByKey = new Map(
      docs.map((d) => [
        d.key as string,
        {
          status: d.status as V2ImageStatus,
          reason: (d as { reason?: string }).reason,
        },
      ]),
    );
    entries = [];
    for (const entry of manifest) {
      const row = statusByKey.get(entry.key);
      if (!row) {
        entries.push(entry);
        continue;
      }
      if (force) {
        entries.push(entry);
        continue;
      }
      if (row.status === 'ready') {
        reused += 1;
        continue;
      }
      if (row.status === 'blocked') blocked += 1;
      if (row.status === 'generating') {
        entries.push(entry);
        continue;
      }
      if (NEED_GENERATE.has(row.status)) {
        entries.push(entry);
      } else {
        reused += 1;
      }
    }
  }

  if (entries.length === 0) {
    return {
      day,
      target_lang,
      lesson_id,
      version,
      missingCount: 0,
      estimateUsd: 0,
      imageSpecsJobId: '',
      jobIds: [],
      keys: [],
      reused,
      blocked,
      generated_planned: 0,
    };
  }

  const estimateUsd = entries.reduce(
    (sum, e) => sum + estimateForEntry(e),
    0,
  );

  const usedToday = await countLessonImagesGeneratedToday();
  const limit = lessonImageDailyLimit();
  if (usedToday + entries.length > limit && !opts.confirmOverCap) {
    const err = new Error(
      `lesson_image_daily_cap: ${usedToday}+${entries.length} > ${limit}`,
    );
    (err as Error & { code?: string; estimate_usd?: number; missing?: number }).code =
      'needs_confirm_over_cap';
    (
      err as Error & { estimate_usd?: number; missing?: number }
    ).estimate_usd = Math.round(estimateUsd * 1000) / 1000;
    (err as Error & { missing?: number }).missing = entries.length;
    throw err;
  }

  const Job = V2JobModel();
  const keys = entries.map((e) => e.key);

  const unlocked = await reclaimGeneratingForKeys(keys);
  if (unlocked > 0) {
    console.info(`[v2-images] unlocked ${unlocked} generating for enqueue keys`);
  }

  if (opts.keys?.length) {
    await Job.deleteMany({
      day,
      target_lang,
      kind: 'image',
      status: { $in: ['queued', 'running', 'failed', 'stale'] },
      'input.key': { $in: keys },
    });
  } else {
    await Job.deleteMany({
      day,
      target_lang,
      kind: { $in: [...IMAGE_JOB_KINDS] },
      status: { $in: ['queued', 'running', 'failed', 'stale'] },
    });
  }

  await markQueued(keys, { clearUrl: force });

  const batchFields = opts.batchId ? { batch_id: opts.batchId } : {};
  const specsDeps = opts.assembleJobId
    ? [hardDep(opts.assembleJobId)]
    : [];

  const specsJob = await Job.create({
    kind: 'image_specs',
    lesson_id,
    day,
    target_lang,
    version,
    status: 'queued',
    depends_on: specsDeps,
    input: { keys, force },
    ...batchFields,
  });

  const imageJobs = await Job.insertMany(
    await Promise.all(
      entries.map(async (entry) => {
        let quality = qualityForImageType(
          entry.source === 'word' || entry.aspect === '1:1' ? 'object' : 'scene',
        );
        try {
          const resolved = await resolveImageScene({
            day,
            key: entry.key,
            itemId: entry.itemId,
            targetLang: target_lang,
          });
          if (resolved.kind) {
            quality = qualityForImageType(resolved.kind);
          }
        } catch {
          // keep heuristic
        }
        return {
          kind: 'image' as const,
          lesson_id,
          day,
          target_lang,
          version,
          status: 'queued' as const,
          // image_specs hard for image_item; one image fail affects nothing else
          depends_on: [hardDep(specsJob._id as mongoose.Types.ObjectId)],
          input: {
            key: entry.key,
            item_id: entry.itemId ?? null,
            manifest_source: entry.source,
            aspect: entry.aspect,
            force,
            quality,
          } satisfies ImageJobInput,
          ...batchFields,
        };
      }),
    ),
  );

  const jobIds = [String(specsJob._id), ...imageJobs.map((j) => String(j._id))];

  return {
    day,
    target_lang,
    lesson_id,
    version,
    missingCount: entries.length,
    estimateUsd: Math.round(estimateUsd * 1000) / 1000,
    imageSpecsJobId: String(specsJob._id),
    jobIds,
    keys,
    reused,
    blocked,
    generated_planned: entries.length,
    capped: usedToday + entries.length > limit,
  };
}
