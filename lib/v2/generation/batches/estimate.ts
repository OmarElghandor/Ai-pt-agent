/**
 * Cost / image estimates before enqueueing a batch (24 §3).
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2JobModel } from '@/lib/v2/mongo/models';
import { buildImageManifest } from '@/lib/v2/images/manifest';
import { loadLessonAndStoryForImages } from '@/lib/v2/images/loadLesson';
import { V2ImageModel } from '@/lib/v2/mongo/models';
const DEFAULT_TEXT_USD_PER_DAY = 0.45;
const DEFAULT_IMAGE_USD = 0.04;

export type BatchEstimate = {
  text_usd: number;
  images_planned: number;
  images_usd: number;
  total_usd: number;
  per_day: Array<{
    day: number;
    text_usd: number;
    images_planned: number;
    images_usd: number;
  }>;
};

async function avgTextUsdPerDay(targetLang: string): Promise<number> {
  if (!mongoConfigured()) return DEFAULT_TEXT_USD_PER_DAY;
  await connectMongo();
  const docs = await V2JobModel()
    .find({
      target_lang: targetLang,
      kind: 'assemble',
      status: 'done',
      usd_estimate: { $gt: 0 },
    })
    .sort({ createdAt: -1 })
    .limit(20)
    .select({ day: 1, usd_estimate: 1 })
    .lean();
  if (!docs.length) return DEFAULT_TEXT_USD_PER_DAY;

  // Sum sibling job costs per day×recent assemble
  const days = [...new Set(docs.map((d) => d.day as number))];
  let total = 0;
  let n = 0;
  for (const day of days.slice(0, 10)) {
    const jobs = await V2JobModel()
      .find({
        day,
        target_lang: targetLang,
        kind: {
          $in: [
            'items',
            'story',
            'outline',
            'page',
            'critic',
            'questions',
            'micro',
            'daily_use',
            'real_world',
            'continuity',
            'assemble',
            'lang_check',
          ],
        },
        status: 'done',
        usd_estimate: { $gt: 0 },
      })
      .select({ usd_estimate: 1 })
      .lean();
    if (!jobs.length) continue;
    total += jobs.reduce((s, j) => s + (Number(j.usd_estimate) || 0), 0);
    n += 1;
  }
  if (!n) return DEFAULT_TEXT_USD_PER_DAY;
  return Math.round((total / n) * 1000) / 1000;
}

async function estimateImagesForDay(
  day: number,
  targetLang: string,
): Promise<{ planned: number; usd: number }> {
  try {
    const { lesson, story } = await loadLessonAndStoryForImages(day);
    if (!lesson && !story) {
      // No lesson yet — rough guess of ~8 images
      return { planned: 8, usd: Math.round(8 * DEFAULT_IMAGE_USD * 1000) / 1000 };
    }
    const pack = lesson?.pack ?? ({ items: [], pages: [], lesson: {} } as never);
    const manifest = buildImageManifest({
      pack,
      story,
      day,
      targetLang,
    });
    const keys = manifest.map((e) => e.key);
    if (!keys.length) return { planned: 0, usd: 0 };
    const ready = await V2ImageModel()
      .find({ key: { $in: keys }, status: 'ready' })
      .select({ key: 1 })
      .lean();
    const readySet = new Set(ready.map((r) => r.key as string));
    const planned = keys.filter((k) => !readySet.has(k)).length;
    const usd = Math.round(planned * DEFAULT_IMAGE_USD * 1000) / 1000;
    return { planned, usd };
  } catch {
    return { planned: 8, usd: Math.round(8 * DEFAULT_IMAGE_USD * 1000) / 1000 };
  }
}

export async function estimateBatch(opts: {
  days: number[];
  targetLang?: string;
  includeImages?: boolean;
}): Promise<BatchEstimate> {
  const targetLang = opts.targetLang ?? 'pt-PT';
  const includeImages = opts.includeImages !== false;
  const textAvg = await avgTextUsdPerDay(targetLang);
  const per_day: BatchEstimate['per_day'] = [];

  for (const day of opts.days) {
    let images_planned = 0;
    let images_usd = 0;
    if (includeImages) {
      const img = await estimateImagesForDay(day, targetLang);
      images_planned = img.planned;
      images_usd = img.usd;
    }
    per_day.push({
      day,
      text_usd: textAvg,
      images_planned,
      images_usd,
    });
  }

  const text_usd =
    Math.round(per_day.reduce((s, d) => s + d.text_usd, 0) * 1000) / 1000;
  const images_planned = per_day.reduce((s, d) => s + d.images_planned, 0);
  const images_usd =
    Math.round(per_day.reduce((s, d) => s + d.images_usd, 0) * 1000) / 1000;

  return {
    text_usd,
    images_planned,
    images_usd,
    total_usd: Math.round((text_usd + images_usd) * 1000) / 1000,
    per_day,
  };
}
