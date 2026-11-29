import { NextResponse } from 'next/server';
import { requireV2User } from '@/lib/v2/auth/session';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { isV2Enabled } from '@/lib/v2/flags';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  buildImageManifest,
  estimateImageCostUsd,
  getImageByKey,
  loadLessonAndStoryForImages,
  resolveImageScene,
} from '@/lib/v2/images';
import {
  buildAuthoredImagePrompt,
  buildImagePrompt,
  sizeForRatio,
  type ImageSpec,
} from '@/lib/v2/generation/images/templates';
import { qualityForImageType } from '@/lib/v2/images/qualityTiers';
import { splitUsageCostUsd } from '@/lib/v2/images/pricing';
import { V2ImageModel } from '@/lib/v2/mongo/models';

export const runtime = 'nodejs';

function previewFinalPrompt(opts: {
  source: 'authored' | 'generated' | 'override';
  scenePrompt: string | null;
  characters: string[];
  storedPrompt?: string | null;
  spec?: ImageSpec | null;
  kind?: ImageSpec['type'] | null;
  theme?: string | null;
}): string {
  if (opts.scenePrompt) {
    const kind = opts.kind ?? opts.spec?.type ?? 'scene';
    return buildAuthoredImagePrompt({
      characters: kind === 'object' ? [] : opts.characters,
      prompt: opts.scenePrompt,
      kind,
      theme: opts.theme ?? opts.spec?.theme,
    });
  }
  if (opts.storedPrompt?.trim()) return opts.storedPrompt;
  if (opts.spec) {
    return buildImagePrompt({
      ...opts.spec,
      characters:
        opts.spec.type === 'object'
          ? []
          : opts.characters.length
            ? opts.characters
            : opts.spec.characters,
    });
  }
  return '';
}

export async function GET(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  const auth = await requireV2User();
  if (auth.error) return auth.error;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  const url = new URL(req.url);
  const day = Number(url.searchParams.get('day'));
  if (!Number.isFinite(day) || day < 1) {
    return NextResponse.json({ error: 'day required' }, { status: 400 });
  }

  const { lesson, story } = await loadLessonAndStoryForImages(day);
  if (!lesson && !story) {
    return NextResponse.json(
      { error: `no lesson/story for day ${day}` },
      { status: 404 },
    );
  }

  const pack = lesson?.pack ?? ({ items: [], pages: [], lesson: {} } as never);
  const targetLang = story?.target_lang ?? lesson?.target_lang ?? 'pt-PT';
  const manifest = buildImageManifest({
    pack,
    story,
    day,
    targetLang,
  });

  const images = [];
  let queued = 0;
  let generating = 0;
  let ready = 0;
  let blocked = 0;
  let failed = 0;
  let flagged = 0;
  let missing = 0;
  let estimate_usd_for_missing = 0;
  let sample_reason: string | null = null;
  let total_cost_usd = 0;
  let retries = 0;
  let cost_refs_usd = 0;
  let cost_output_usd = 0;
  let cost_qa_usd = 0;
  let reused = 0;
  let generated_with_attempts = 0;

  for (const entry of manifest) {
    const resolved = await resolveImageScene({
      day,
      key: entry.key,
      itemId: entry.itemId,
      targetLang,
    });
    const doc = await getImageByKey(entry.key);
    const characters =
      resolved.characters.length > 0
        ? resolved.characters
        : ((doc?.spec as ImageSpec | null | undefined)?.characters ?? []);
    const scene_prompt =
      resolved.prompt_override ??
      resolved.authored?.prompt ??
      null;
    const source =
      resolved.source !== 'generated'
        ? resolved.source
        : ((doc?.prompt_source as 'authored' | 'generated' | 'override' | null) ??
          'generated');
    const storedSpec = (doc?.spec as ImageSpec | null | undefined) ?? null;
    const final_prompt = previewFinalPrompt({
      source,
      scenePrompt: resolved.scenePrompt,
      characters,
      storedPrompt: doc?.prompt,
      spec: storedSpec,
      kind: resolved.kind ?? storedSpec?.type ?? null,
      theme: resolved.theme ?? storedSpec?.theme ?? null,
    });

    const status = doc?.status ?? 'missing';
    const reason = doc?.reason ?? null;
    if (status === 'queued') queued += 1;
    else if (status === 'generating') generating += 1;
    else if (status === 'ready') ready += 1;
    else if (status === 'blocked') {
      blocked += 1;
      if (!sample_reason && reason) sample_reason = reason;
    } else if (status === 'failed') {
      failed += 1;
      if (!sample_reason && reason) sample_reason = reason;
    } else if (status === 'flagged') {
      flagged += 1;
      if (!sample_reason && reason) sample_reason = reason;
    }
    const needsGen =
      !doc ||
      status === 'missing' ||
      status === 'queued' ||
      status === 'failed' ||
      status === 'flagged' ||
      status === 'blocked';
    if (needsGen) {
      missing += 1;
      const size = sizeForRatio(
        entry.aspect === '16:9'
          ? '16:9'
          : entry.aspect === '4:3'
            ? '4:3'
            : '1:1',
      );
      const qType =
        resolved.kind ??
        storedSpec?.type ??
        (entry.aspect === '1:1' ? 'object' : 'scene');
      estimate_usd_for_missing += estimateImageCostUsd({
        size,
        quality: qualityForImageType(qType),
      });
    }

    const attempts = (doc as { attempts?: Array<Record<string, unknown>> } | null)
      ?.attempts;
    if (Array.isArray(attempts) && attempts.length > 0) {
      generated_with_attempts += 1;
      if (attempts.length > 1) retries += attempts.length - 1;
      for (const a of attempts) {
        const split = splitUsageCostUsd(
          (a.usage as Parameters<typeof splitUsageCostUsd>[0]) ?? null,
        );
        cost_refs_usd += split.refs_usd;
        cost_output_usd += split.output_usd;
        cost_qa_usd += Number(a.qa_cost_usd ?? 0);
      }
    } else if (status === 'ready' || status === 'flagged') {
      // Ready without recorded attempts → reused from another lesson/deck or upload.
      reused += 1;
    }
    total_cost_usd += Number(doc?.cost_usd ?? 0);

    images.push({
      key: entry.key,
      item_id: entry.itemId ?? null,
      manifest_source: entry.source,
      aspect: entry.aspect,
      ratio: resolved.ratio ?? entry.aspect,
      characters,
      source,
      scene_prompt,
      prompt_override: resolved.prompt_override,
      final_prompt,
      status,
      reason,
      url: doc?.url ?? null,
      cost_usd: doc?.cost_usd ?? null,
      attempts_count: Array.isArray(attempts) ? attempts.length : 0,
    });
  }

  return NextResponse.json({
    day,
    images,
    queued,
    generating,
    ready,
    blocked,
    failed,
    flagged,
    missing,
    sample_reason,
    estimate_usd_for_missing: Math.round(estimate_usd_for_missing * 1000) / 1000,
    cost: {
      total_usd: Math.round(total_cost_usd * 1000) / 1000,
      refs_usd: Math.round(cost_refs_usd * 1000) / 1000,
      output_usd: Math.round(cost_output_usd * 1000) / 1000,
      qa_usd: Math.round(cost_qa_usd * 1000) / 1000,
      retries,
      flagged,
      generated: generated_with_attempts,
      reused,
    },
  });
}
export async function PATCH(req: Request) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  const body = (await req.json().catch(() => null)) as {
    key?: string;
    prompt_override?: string | null;
  } | null;
  if (!body?.key) {
    return NextResponse.json({ error: 'key required' }, { status: 400 });
  }

  await connectMongo();
  const override =
    typeof body.prompt_override === 'string' ? body.prompt_override.trim() : '';
  const updated = await V2ImageModel().findOneAndUpdate(
    { key: body.key },
    override
      ? {
          $set: {
            prompt_override: override,
            prompt_source: 'override',
          },
          $setOnInsert: {
            key: body.key,
            status: 'missing',
            kind: 'content',
            cost_usd: 0,
            version: 1,
            used_by: [],
          },
        }
      : {
          $unset: { prompt_override: 1 },
          $setOnInsert: {
            key: body.key,
            status: 'missing',
            kind: 'content',
            cost_usd: 0,
            version: 1,
            used_by: [],
          },
        },
    { upsert: true, returnDocument: 'after' },
  );

  return NextResponse.json({
    ok: true,
    key: body.key,
    prompt_override: updated?.prompt_override ?? null,
    prompt_source: updated?.prompt_source ?? null,
  });
}
