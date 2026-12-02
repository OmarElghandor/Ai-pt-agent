import { connectMongo, mongoConfigured } from '@/lib/mongo';
import type { ImageSpec } from '@/lib/v2/generation/images/templates';
import { estimateImageCostUsd } from '@/lib/v2/images/pricing';
import {
  V2ImageModel,
  V2JobModel,
} from '@/lib/v2/mongo/models';
import {
  V2LibraryBriefModel,
  V2LibraryEpisodeModel,
} from '@/lib/v2/mongo/libraryModels';
import { ScriptError } from './scriptGenerate';
import { LIBRARY_LANG, type EpisodeStages, type LibraryFormat } from './types';

/**
 * Library episode images (14 §2.9, 14d §2.2g, 14f §5).
 * Keys from buildImageManifest; generation uses the same v2_images + image
 * jobs as deck/lesson vocab (day 0 + drainDeckImageJobs).
 */

export type ImageRow = {
  key: string;
  kind: 'scene' | 'cover' | 'portrait';
  scene?: number;
  speaker?: string;
  spec: string;
  status: 'missing' | 'ready' | 'queued' | 'generating' | 'failed';
  url?: string | null;
};

const ESTIMATE_USD_FALLBACK = 0.04;

/** Real CDN/local URLs only — leftover stub:// rows must be regenerated. */
export function isUsableImageUrl(url: string | null | undefined): boolean {
  const u = url?.trim();
  if (!u) return false;
  if (u.startsWith('stub://')) return false;
  return true;
}

export function buildImageManifest(episode: {
  slug: string;
  type: string;
  format?: string | null;
  lines: { scene?: number }[];
  cast?: { voice_key?: string; key?: string; learner?: boolean }[];
  intro_eg?: string;
  title_ar?: string | null;
}): ImageRow[] {
  const format = episode.format as LibraryFormat | undefined;
  if (format === 'phone_call' || format === 'chat') {
    const cast = episode.cast ?? [];
    const keys =
      cast.length >= 2
        ? cast.slice(0, 2).map((c) => c.key ?? c.voice_key ?? 'speaker')
        : ['a', 'b'];
    const placeHint = episode.intro_eg ?? episode.title_ar ?? episode.slug;
    const pose =
      format === 'chat'
        ? 'sitting on a sofa chatting'
        : 'from the chest up holding a phone';
    return keys.map((speaker) => ({
      key: `library.pt-PT.${episode.slug}.portrait-${speaker}`,
      kind: 'portrait' as const,
      speaker,
      spec: `3:4 portrait of character "${speaker}" ${pose}, ink and watercolour house style, soft fading edges, generic place. Mood from: ${placeHint}. No tiles, flags, landmarks, or readable text.`,
      status: 'missing' as const,
    }));
  }
  if (episode.type === 'podcast') {
    return [
      {
        key: `library.pt-PT.${episode.slug}.cover`,
        kind: 'cover',
        spec: `Generic place cover for a phone-call or conversation podcast. No place badges, no city names, no readable text. Mood from: ${episode.intro_eg ?? episode.title_ar ?? episode.slug}`,
        status: 'missing',
      },
    ];
  }
  const scenes = [
    ...new Set(
      (episode.lines ?? [])
        .map((l) => l.scene ?? 1)
        .filter((n) => Number.isInteger(n) && n >= 1),
    ),
  ].sort((a, b) => a - b);
  const list = scenes.length ? scenes : [1];
  return list.map((scene) => ({
    key: `library.pt-PT.${episode.slug}.scene-${scene}`,
    kind: 'scene' as const,
    scene,
    spec: `16:9 story scene ${scene} in a generic place. Cast mid-conversation. No place badges, no landmarks, no readable signage, no text in the image. Setup: ${episode.intro_eg ?? ''}`,
    status: 'missing' as const,
  }));
}

function libraryUsedBy(slug: string): string {
  return `library:${slug}`;
}

function libraryLessonId(slug: string): string {
  return `library.${slug}`;
}

/** Minimal ImageSpec shell; real prompt lives in prompt_override. */
export function imageSpecForLibraryKind(
  kind: ImageRow['kind'],
  prompt: string,
): ImageSpec {
  if (kind === 'portrait') {
    return {
      type: 'object',
      subject: prompt.slice(0, 240),
      characters: [],
      intent: prompt.slice(0, 280),
      must_avoid: ['text', 'letters', 'numbers', 'flags', 'landmarks'],
    };
  }
  return {
    type: 'scene',
    subject: prompt.slice(0, 240),
    characters: [],
    intent: prompt.slice(0, 280),
    must_avoid: ['text', 'letters', 'numbers', 'flags', 'landmarks'],
  };
}

function estimatePerImage(kind: ImageRow['kind']): number {
  try {
    const size = kind === 'portrait' ? '1024x1024' : '1536x1024';
    return estimateImageCostUsd({
      model:
        process.env.OPENAI_IMAGE_MODEL?.trim() ||
        'gpt-image-2.5-flare-2026-09-08',
      size,
      quality: 'low',
    });
  } catch {
    return ESTIMATE_USD_FALLBACK;
  }
}

type StoredImage = { url?: string; status?: string; spec?: string };

export async function getEpisodeImages(slug: string, lang = LIBRARY_LANG) {
  if (!mongoConfigured()) throw new Error('MongoDB not configured');
  await connectMongo();
  const episode = await V2LibraryEpisodeModel()
    .findOne({ target_lang: lang, slug })
    .sort({ version: -1 })
    .lean();
  if (!episode) throw new ScriptError('not found', 404);
  const manifest = buildImageManifest({
    slug: episode.slug,
    type: episode.type,
    format: (episode as { format?: string }).format,
    cast: (episode.cast ?? []) as {
      voice_key?: string;
      key?: string;
      learner?: boolean;
    }[],
    lines: (episode.lines ?? []) as { scene?: number }[],
    intro_eg: episode.intro_eg ?? undefined,
    title_ar: episode.title_ar,
  });
  const stored = (episode.images ?? {}) as Record<string, StoredImage>;
  const keys = manifest.map((r) => r.key);
  const docs = await V2ImageModel()
    .find({ key: { $in: keys } })
    .select({ key: 1, status: 1, url: 1, prompt_override: 1 })
    .lean();
  const byKey = new Map(docs.map((d) => [d.key as string, d]));

  // Sync ready urls onto episode.images (best-effort, non-blocking for GET).
  const toSync: { key: string; url: string }[] = [];
  for (const d of docs) {
    if (
      d.status === 'ready' &&
      isUsableImageUrl(d.url as string | undefined) &&
      !isUsableImageUrl(stored[d.key as string]?.url)
    ) {
      toSync.push({ key: d.key as string, url: String(d.url) });
    }
  }
  if (toSync.length) {
    void syncEpisodeImageUrls(slug, toSync, lang).catch(() => undefined);
  }

  const rows: ImageRow[] = manifest.map((row) => {
    const live = byKey.get(row.key);
    const s = stored[row.key];
    const liveStatus = live?.status as string | undefined;
    const liveUrl = live?.url as string | undefined;
    const storedUrl = s?.url;
    const url = isUsableImageUrl(liveUrl)
      ? liveUrl!
      : isUsableImageUrl(storedUrl)
        ? storedUrl!
        : null;
    const topic =
      (typeof live?.prompt_override === 'string' &&
        live.prompt_override.trim()) ||
      (typeof s?.spec === 'string' && s.spec.trim()) ||
      row.spec;
    let status: ImageRow['status'] = 'missing';
    // Live job status wins over stale denormalized urls (incl. stub:// leftovers).
    if (liveStatus === 'queued') status = 'queued';
    else if (liveStatus === 'generating') status = 'generating';
    else if (liveStatus === 'failed') status = 'failed';
    else if (liveStatus === 'ready' && url) status = 'ready';
    else if (s?.status === 'queued') status = 'queued';
    else if (url) status = 'ready';
    return {
      ...row,
      spec: topic,
      status,
      url,
    };
  });

  const missing = rows.filter(
    (r) => r.status === 'missing' || r.status === 'failed',
  ).length;
  const ready = rows.filter((r) => r.status === 'ready').length;
  const active = rows.some(
    (r) => r.status === 'queued' || r.status === 'generating',
  );
  const defaultPrompt =
    (episode.intro_eg && String(episode.intro_eg).trim()) ||
    manifest[0]?.spec ||
    '';

  return {
    rows,
    default_prompt: defaultPrompt,
    estimate_usd_for_missing: Math.round(missing * estimatePerImage(manifest[0]?.kind ?? 'scene') * 10000) / 10000,
    active,
    stage: active
      ? 'queued'
      : ready === 0
        ? 'none'
        : ready === rows.length
          ? 'ready'
          : 'partial',
  };
}

export async function syncEpisodeImageUrls(
  slug: string,
  updates: { key: string; url: string }[],
  lang = LIBRARY_LANG,
) {
  if (!updates.length) return;
  if (!mongoConfigured()) return;
  await connectMongo();
  const episode = await V2LibraryEpisodeModel()
    .findOne({ target_lang: lang, slug })
    .sort({ version: -1 });
  if (!episode) return;
  const images = {
    ...((episode.images as Record<string, StoredImage>) ?? {}),
  };
  for (const u of updates) {
    images[u.key] = { ...images[u.key], url: u.url, status: 'ready' };
  }
  episode.images = images;
  const manifest = buildImageManifest({
    slug: episode.slug,
    type: episode.type,
    format: (episode as { format?: string }).format,
    cast: (episode.cast ?? []) as {
      voice_key?: string;
      key?: string;
      learner?: boolean;
    }[],
    lines: (episode.lines ?? []) as { scene?: number }[],
    intro_eg: episode.intro_eg ?? undefined,
    title_ar: episode.title_ar,
  });
  const ready = manifest.filter((r) => images[r.key]?.url).length;
  episode.stages = {
    ...episode.stages,
    images: {
      status:
        ready === 0
          ? 'none'
          : ready === manifest.length
            ? 'ready'
            : 'partial',
      stale: false,
      updated_at: new Date(),
    },
  } as EpisodeStages;
  episode.markModified('images');
  episode.markModified('stages');
  await episode.save();
}

export type EnqueueLibraryImagesResult = {
  ok: true;
  slug: string;
  enqueued: number;
  keys: string[];
  jobIds: string[];
  reused: number;
  estimate_usd: number;
  prompt: string;
};

/** Persist topic prompt onto brief + latest episode without full brief validation. */
export async function saveEpisodeTopicPrompt(
  slug: string,
  prompt: string,
  lang = LIBRARY_LANG,
) {
  if (!mongoConfigured()) throw new Error('MongoDB not configured');
  await connectMongo();
  const text = prompt.trim();
  await V2LibraryBriefModel().updateOne(
    { target_lang: lang, slug },
    { $set: { intro_eg: text, admin_edited: true } },
  );
  const episode = await V2LibraryEpisodeModel()
    .findOne({ target_lang: lang, slug })
    .sort({ version: -1 })
    .select('_id');
  if (episode) {
    await V2LibraryEpisodeModel().updateOne(
      { _id: episode._id },
      { $set: { intro_eg: text } },
    );
  }
  return { ok: true as const, intro_eg: text };
}

/**
 * Enqueue library image jobs (day 0), same pipeline as deck vocab cards.
 * One admin prompt → prompt_override on every key in the run.
 */
export async function enqueueLibraryEpisodeImages(
  slug: string,
  opts: { prompt?: string; force?: boolean; lang?: string } = {},
): Promise<EnqueueLibraryImagesResult> {
  if (!mongoConfigured()) throw new Error('MongoDB not configured');
  await connectMongo();
  const lang = opts.lang ?? LIBRARY_LANG;
  const force = Boolean(opts.force);
  const episode = await V2LibraryEpisodeModel()
    .findOne({ target_lang: lang, slug })
    .sort({ version: -1 });
  if (!episode) throw new ScriptError('not found', 404);

  const manifest = buildImageManifest({
    slug: episode.slug,
    type: episode.type,
    format: (episode as { format?: string }).format,
    cast: (episode.cast ?? []) as {
      voice_key?: string;
      key?: string;
      learner?: boolean;
    }[],
    lines: (episode.lines ?? []) as { scene?: number }[],
    intro_eg: episode.intro_eg ?? undefined,
    title_ar: episode.title_ar,
  });
  if (!manifest.length) {
    return {
      ok: true,
      slug,
      enqueued: 0,
      keys: [],
      jobIds: [],
      reused: 0,
      estimate_usd: 0,
      prompt: '',
    };
  }

  const prompt =
    (opts.prompt?.trim() ||
      episode.intro_eg?.trim() ||
      manifest[0]?.spec ||
      '').trim();
  if (!prompt) {
    throw new ScriptError('prompt required', 400, 'prompt_required');
  }

  if (opts.prompt?.trim()) {
    await saveEpisodeTopicPrompt(slug, prompt, lang);
  }

  const existing = await V2ImageModel()
    .find({ key: { $in: manifest.map((m) => m.key) } })
    .select({ key: 1, status: 1, url: 1 })
    .lean();
  const statusByKey = new Map(
    existing.map((d) => [d.key as string, d]),
  );

  const toEnqueue: ImageRow[] = [];
  let reused = 0;
  for (const row of manifest) {
    const doc = statusByKey.get(row.key);
    if (
      !force &&
      doc?.status === 'ready' &&
      isUsableImageUrl(doc.url as string | undefined)
    ) {
      reused += 1;
      continue;
    }
    toEnqueue.push(row);
  }

  const usedBy = libraryUsedBy(slug);
  const lesson_id = libraryLessonId(slug);
  const model =
    process.env.OPENAI_IMAGE_MODEL?.trim() ||
    'gpt-image-2.5-flare-2026-09-08';
  const quality = 'low' as const;
  const jobIds: string[] = [];
  const keys: string[] = [];
  const images = {
    ...((episode.images as Record<string, StoredImage>) ?? {}),
  };

  for (const row of toEnqueue) {
    const spec = imageSpecForLibraryKind(row.kind, prompt);
    await V2ImageModel().findOneAndUpdate(
      { key: row.key },
      {
        $set: {
          status: 'queued',
          reason: null,
          url: null,
          spec,
          type: spec.type,
          kind: 'content',
          prompt_override: prompt,
          prompt_source: 'override',
        },
        $addToSet: { used_by: usedBy },
        $setOnInsert: {
          key: row.key,
          cost_usd: 0,
          version: 1,
        },
      },
      { upsert: true },
    );

    const job = await V2JobModel().create({
      kind: 'image',
      status: 'queued',
      lesson_id,
      day: 0,
      target_lang: lang,
      version: 1,
      attempts: [],
      input: {
        key: row.key,
        source: 'library',
        library_slug: slug,
        manifest_source: row.kind === 'portrait' ? 'word' : 'story_scene',
        aspect: row.kind === 'portrait' ? '1:1' : '16:9',
        force: true,
        quality,
        model,
        prompt_override: prompt,
      },
    });
    jobIds.push(String(job._id));
    keys.push(row.key);
    images[row.key] = {
      status: 'queued',
      spec: prompt,
    };
  }

  // Attach already-ready urls
  if (reused) {
    for (const row of manifest) {
      const doc = statusByKey.get(row.key);
      if (
        doc?.status === 'ready' &&
        isUsableImageUrl(doc.url as string | undefined)
      ) {
        images[row.key] = {
          ...images[row.key],
          url: String(doc.url),
          status: 'ready',
          spec: prompt,
        };
      }
    }
  }

  episode.images = images;
  const readyCount = manifest.filter((r) =>
    isUsableImageUrl(images[r.key]?.url),
  ).length;
  episode.stages = {
    ...episode.stages,
    images: {
      status: keys.length
        ? 'queued'
        : readyCount === manifest.length
          ? 'ready'
          : readyCount === 0
            ? 'none'
            : 'partial',
      stale: false,
      updated_at: new Date(),
    },
  } as EpisodeStages;
  episode.markModified('images');
  episode.markModified('stages');
  await episode.save();

  return {
    ok: true,
    slug,
    enqueued: keys.length,
    keys,
    jobIds,
    reused,
    estimate_usd:
      Math.round(
        keys.reduce((sum, k) => {
          const row = manifest.find((m) => m.key === k);
          return sum + estimatePerImage(row?.kind ?? 'scene');
        }, 0) * 10000,
      ) / 10000,
    prompt,
  };
}

/** @deprecated Prefer enqueueLibraryEpisodeImages; kept for upload/manual url writes. */
export async function setEpisodeImage(
  slug: string,
  key: string,
  patch: { url?: string; status?: string; spec?: string },
  lang = LIBRARY_LANG,
) {
  if (!mongoConfigured()) throw new Error('MongoDB not configured');
  await connectMongo();
  const episode = await V2LibraryEpisodeModel()
    .findOne({ target_lang: lang, slug })
    .sort({ version: -1 });
  if (!episode) throw new ScriptError('not found', 404);
  const images = {
    ...((episode.images as Record<string, unknown>) ?? {}),
  };
  images[key] = { ...(images[key] as object), ...patch };
  episode.images = images;
  const all = buildImageManifest({
    slug: episode.slug,
    type: episode.type,
    format: (episode as { format?: string }).format,
    lines: (episode.lines ?? []) as { scene?: number }[],
    intro_eg: episode.intro_eg ?? undefined,
    title_ar: episode.title_ar,
  });
  const ready = all.filter((r) => (images[r.key] as { url?: string })?.url).length;
  episode.stages = {
    ...episode.stages,
    images: {
      status:
        ready === 0 ? 'none' : ready === all.length ? 'ready' : 'partial',
      stale: false,
      updated_at: new Date(),
    },
  } as EpisodeStages;
  episode.markModified('images');
  episode.markModified('stages');
  await episode.save();
  return getEpisodeImages(slug, lang);
}
