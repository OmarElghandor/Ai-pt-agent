import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { descriptionForPrompt, isRegistryCharacter } from '@/lib/v2/characters/registry';
import {
  STYLE_PROMPT,
  buildAuthoredImagePrompt,
  buildImagePrompt,
  sizeForRatio,
  sizeForType,
  type ImageSpec,
} from '@/lib/v2/generation/images/templates';
import type { PromptSource } from './resolveScene';
import { numberCardDigit } from './numberCard';
import {
  editImage,
  generateImage,
  type ImageRefInput,
} from '@/lib/v2/generation/images/openaiEdit';
import { visionQa, type VisionQaResult } from '@/lib/v2/generation/images/visionQa';
import {
  LEVEL_BLANK_TEXT_LINE,
  sceneNeedsBlankTextLine,
} from '@/lib/v2/decks/levelsImages';
import { V2ImageModel, type V2ImageDoc } from '@/lib/v2/mongo/models';
import {
  CHARACTER_IDS,
  STYLE_ANCHOR_KEY,
  STYLE_ANCHOR_OBJECT_KEY,
  characterIdFromKey,
  characterImageKey,
  isCharacterKey,
} from './keys';
import {
  cloudinaryRefUrl,
  REF_IMAGE_WIDTH,
} from './cloudinaryUrl';
import {
  costFromUsageUsd,
  imageModelId,
  type ImageApiUsage,
  type ImageQuality,
} from './pricing';
import { isWordImageType, qualityForImageType } from './qualityTiers';
import { denormalizeReadyImage } from './rehydrate';
import {
  LOCAL_DEV_REF_REASON,
  cloudinaryConfigured,
  isLocalImageUrl,
  isLoopbackImageUrl,
  resolveLocalPathFromUrl,
  uploadImage,
  urlUnusableAsRef,
} from './storage';
import type { V2ImageStatus } from './types';

const STALE_GENERATING_MS = 10 * 60 * 1000;
const MAX_SHEETS_PER_IMAGE = 2;
const LOCKABLE: V2ImageStatus[] = [
  'missing',
  'queued',
  'failed',
  'flagged',
  'blocked',
];
/** When force-regenerating, ready images may be reclaimed too. */
const LOCKABLE_FORCE: V2ImageStatus[] = [
  ...LOCKABLE,
  'ready',
  'generating',
];

export type ImageAttemptRecord = {
  at: Date;
  model?: string;
  size?: string;
  quality?: string;
  endpoint?: 'edits' | 'generations';
  usage?: ImageApiUsage | null;
  cost_usd: number;
  qa_cost_usd: number;
  qa_ok?: boolean;
  reason?: string;
};

export type GenerateOneResult = {
  doc: LeanImage;
  skipped: boolean;
  reason?: string;
};

type LeanImage = {
  key: string;
  kind?: string | null;
  type?: string | null;
  spec?: ImageSpec | null;
  prompt?: string | null;
  prompt_override?: string | null;
  prompt_source?: PromptSource | null;
  status: V2ImageStatus;
  url?: string | null;
  public_id?: string | null;
  cloudinary_version?: number | null;
  qa?: unknown;
  /** Level cards: failing QA checks while status stays ready (22 §11). */
  qa_note?: unknown;
  cost_usd?: number | null;
  attempts?: ImageAttemptRecord[];
  version?: number | null;
  used_by?: string[];
  reason?: string | null;
  generating_started_at?: Date | null;
};

/** Build qa_note from a failed level-card vision QA. */
export function buildLevelCardQaNote(qa: VisionQaResult): {
  failing: string[];
  answers: VisionQaResult['answers'];
  style_fail_reason?: string | null;
} {
  const failing = (
    ['no_text', 'style_ok', 'meaning_ok'] as const
  ).filter((k) => qa.answers[k] === false);
  return {
    failing,
    answers: qa.answers,
    ...(qa.answers.style_ok === false
      ? { style_fail_reason: qa.style_fail_reason ?? null }
      : {}),
  };
}

function toLean(doc: V2ImageDoc | Record<string, unknown>): LeanImage {
  const d = doc as LeanImage;
  return {
    key: d.key,
    kind: d.kind,
    type: d.type,
    spec: d.spec as ImageSpec | null | undefined,
    prompt: d.prompt,
    prompt_override: d.prompt_override,
    prompt_source: d.prompt_source,
    status: d.status,
    url: d.url,
    public_id: d.public_id,
    cloudinary_version: d.cloudinary_version,
    qa: d.qa,
    qa_note: d.qa_note,
    cost_usd: d.cost_usd,
    attempts: d.attempts,
    version: d.version,
    used_by: d.used_by,
    reason: d.reason,
    generating_started_at: d.generating_started_at,
  };
}

/** In-memory ref cache for one generate call tree. */
type RefCache = Map<string, Buffer>;

async function fetchRefBuffer(url: string, cache: RefCache): Promise<Buffer> {
  const hit = cache.get(url);
  if (hit) return hit;
  if (cloudinaryConfigured() && (isLocalImageUrl(url) || isLoopbackImageUrl(url))) {
    throw new Error(LOCAL_DEV_REF_REASON);
  }
  const local = resolveLocalPathFromUrl(url);
  if (local) {
    const { readFileSync: read } = await import('node:fs');
    const buf = read(local);
    cache.set(url, buf);
    return buf;
  }
  if (url.startsWith('http://') || url.startsWith('https://')) {
    if (isLoopbackImageUrl(url) && cloudinaryConfigured()) {
      throw new Error(LOCAL_DEV_REF_REASON);
    }
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch ref ${url}: ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    cache.set(url, buf);
    return buf;
  }
  if (cloudinaryConfigured()) {
    throw new Error(LOCAL_DEV_REF_REASON);
  }
  const base =
    process.env.V2_PUBLIC_ORIGIN?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    'http://127.0.0.1:3000';
  const absolute = new URL(url, base).toString();
  if (isLoopbackImageUrl(absolute)) {
    throw new Error(LOCAL_DEV_REF_REASON);
  }
  const res = await fetch(absolute);
  if (!res.ok) throw new Error(`Failed to fetch ref ${url}: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  cache.set(url, buf);
  return buf;
}

/** Prefer a downscaled Cloudinary URL for edit references. */
async function fetchEditRefBuffer(
  url: string,
  cache: RefCache,
): Promise<Buffer> {
  const refUrl = cloudinaryRefUrl(url, REF_IMAGE_WIDTH) ?? url;
  return fetchRefBuffer(refUrl, cache);
}

async function ensureDoc(key: string, seed?: Partial<LeanImage>): Promise<LeanImage> {
  await connectMongo();
  const Model = V2ImageModel();
  const existing = await Model.findOne({ key }).lean();
  if (existing) return toLean(existing as V2ImageDoc);
  const created = await Model.create({
    key,
    status: 'missing' as const,
    cost_usd: 0,
    attempts: [],
    version: 1,
    used_by: [],
    ...(seed?.kind
      ? {
          kind: seed.kind as 'character_ref' | 'style_anchor' | 'content',
        }
      : {}),
    ...(seed?.type ? { type: seed.type } : {}),
    ...(seed?.spec ? { spec: seed.spec } : {}),
  });
  return toLean(created);
}

/**
 * Claim the key for generation. Returns null if another worker holds it.
 * Stale generating (>10m) is reset and reclaimed.
 * Pass force=true to reclaim a ready image for overwrite regenerate.
 */
export async function claimImageLock(
  key: string,
  opts?: { force?: boolean },
): Promise<LeanImage | null> {
  if (!mongoConfigured()) throw new Error('MongoDB not configured');
  await connectMongo();
  const Model = V2ImageModel();
  const staleBefore = new Date(Date.now() - STALE_GENERATING_MS);

  await Model.updateOne(
    {
      key,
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

  await ensureDoc(key);

  const claimed = await Model.findOneAndUpdate(
    {
      key,
      status: { $in: opts?.force ? LOCKABLE_FORCE : LOCKABLE },
    },
    {
      $set: {
        status: 'generating',
        generating_started_at: new Date(),
        reason: null,
      },
    },
    { returnDocument: 'after' },
  );

  return claimed ? toLean(claimed) : null;
}

async function getReadyCharacterSheet(
  characterId: string,
): Promise<LeanImage | null> {
  await connectMongo();
  const doc = await V2ImageModel()
    .findOne({
      key: characterImageKey(characterId),
      status: { $in: ['ready', 'flagged'] },
      url: { $exists: true, $ne: '' },
    })
    .lean();
  if (!doc) return null;
  const lean = toLean(doc as V2ImageDoc);
  if (urlUnusableAsRef(lean.url)) return null;
  return lean;
}

/** True when a character sheet doc exists but only has a local/loopback URL. */
async function characterSheetHasLocalDevUrl(
  characterId: string,
): Promise<boolean> {
  await connectMongo();
  const doc = await V2ImageModel()
    .findOne({ key: characterImageKey(characterId) })
    .select({ url: 1 })
    .lean();
  return Boolean(doc?.url && urlUnusableAsRef(String(doc.url)));
}

async function getReadyStyleAnchor(): Promise<LeanImage | null> {
  await connectMongo();
  const doc = await V2ImageModel()
    .findOne({
      key: STYLE_ANCHOR_KEY,
      status: 'ready',
      url: { $exists: true, $ne: '' },
    })
    .lean();
  if (!doc) return null;
  const lean = toLean(doc as V2ImageDoc);
  if (urlUnusableAsRef(lean.url)) return null;
  return lean;
}

/** Prefer ready; else any style_anchor doc that still has a downloadable url. */
async function getUsableStyleAnchor(): Promise<LeanImage | null> {
  const ready = await getReadyStyleAnchor();
  if (ready?.url) return ready;
  await connectMongo();
  const doc = await V2ImageModel()
    .findOne({
      key: STYLE_ANCHOR_KEY,
      url: { $exists: true, $ne: '' },
    })
    .lean();
  if (!doc) return null;
  const lean = toLean(doc as V2ImageDoc);
  if (urlUnusableAsRef(lean.url)) return null;
  return lean;
}

async function styleAnchorHasLocalDevUrl(): Promise<boolean> {
  await connectMongo();
  const doc = await V2ImageModel()
    .findOne({ key: STYLE_ANCHOR_KEY })
    .select({ url: 1 })
    .lean();
  return Boolean(doc?.url && urlUnusableAsRef(String(doc.url)));
}

async function uploadObjectStyleAnchorFromDisk(): Promise<LeanImage | null> {
  const localPath = path.join(
    process.cwd(),
    'content/v2/assets/style-anchor-object.png',
  );
  if (!existsSync(localPath)) return null;

  const buffer = readFileSync(localPath);
  const uploaded = await uploadImage({
    key: STYLE_ANCHOR_OBJECT_KEY,
    buffer,
  });
  const Model = V2ImageModel();
  await Model.findOneAndUpdate(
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
  const doc = await Model.findOne({ key: STYLE_ANCHOR_OBJECT_KEY }).lean();
  return doc ? toLean(doc as V2ImageDoc) : null;
}

async function getUsableObjectStyleAnchor(): Promise<LeanImage | null> {
  await connectMongo();
  const existing = await V2ImageModel()
    .findOne({
      key: STYLE_ANCHOR_OBJECT_KEY,
      url: { $exists: true, $ne: '' },
    })
    .lean();
  if (existing) {
    const lean = toLean(existing as V2ImageDoc);
    if (!urlUnusableAsRef(lean.url)) return lean;
    // Local/loopback URL under Cloudinary — re-upload from bundled asset.
  }

  return uploadObjectStyleAnchorFromDisk();
}

function characterBootstrapPrompt(characterId: string): string {
  const desc =
    descriptionForPrompt(characterId) ||
    `${characterId}, adult language-learning character`;
  return [
    STYLE_PROMPT,
    '',
    `Character reference sheet for ${desc}.`,
    'Plain warm cream background. Two views side by side: front view and three-quarter view.',
    'Same outfit and colors in both views. Full body. No text, no labels, no watermark.',
  ].join('\n');
}

function styleAnchorBootstrapPrompt(): string {
  return [
    STYLE_PROMPT,
    '',
    'Style anchor only: a simple ceramic coffee cup on a plain warm cream background.',
    'No people. No text. This image exists only to show line weight, palette and shading.',
  ].join('\n');
}

type ModelAttemptResult = {
  buffer: Buffer;
  cost: number;
  attempt: ImageAttemptRecord;
};

async function runModelAttempt(opts: {
  prompt: string;
  size: '1024x1024' | '1536x1024';
  quality: ImageQuality;
  references: ImageRefInput[] | null;
  model?: string;
}): Promise<ModelAttemptResult> {
  const model = opts.model?.trim() || imageModelId();
  const endpoint = opts.references?.length ? 'edits' : 'generations';
  const result = opts.references?.length
    ? await editImage({
        prompt: opts.prompt,
        references: opts.references,
        size: opts.size,
        quality: opts.quality,
        model,
      })
    : await generateImage({
        prompt: opts.prompt,
        size: opts.size,
        quality: opts.quality,
        model,
      });

  const cost = costFromUsageUsd({
    model: result.model,
    usage: result.usage,
    size: opts.size,
    quality: opts.quality,
  });

  const attempt: ImageAttemptRecord = {
    at: new Date(),
    model: result.model,
    size: opts.size,
    quality: opts.quality,
    endpoint,
    usage: result.usage,
    cost_usd: cost,
    qa_cost_usd: 0,
  };

  return { buffer: result.buffer, cost, attempt };
}

/** Word kinds: retry only for text-in-image or wrong person count. */
function shouldRetryWordQa(qa: VisionQaResult): boolean {
  if (qa.ok) return false;
  const a = qa.answers;
  const hardFail =
    !a.subject_clear ||
    !a.style_ok ||
    !a.meaning_ok ||
    !a.interacting_ok ||
    a.object_frame_ok === false ||
    a.theme_ok === false;
  if (hardFail) return false;
  return !a.no_text || !a.person_count_ok;
}

/** Whether to spend a second image call after QA fail (22 §5.0 / §11). */
export function shouldRetryImageAfterQa(opts: {
  levelCard?: boolean;
  wordKind: boolean;
  qa: VisionQaResult;
}): boolean {
  if (opts.levelCard) return false;
  if (opts.qa.ok) return false;
  return opts.wordKind ? shouldRetryWordQa(opts.qa) : true;
}

async function appendAttempts(
  key: string,
  records: ImageAttemptRecord[],
): Promise<void> {
  if (!records.length) return;
  await connectMongo();
  await V2ImageModel().updateOne(
    { key },
    { $push: { attempts: { $each: records } } },
  );
}

async function finalizeReady(opts: {
  key: string;
  buffer: Buffer;
  prompt: string;
  spec?: ImageSpec;
  kind?: string;
  type?: string;
  qa?: unknown;
  costAdd: number;
  attempts?: ImageAttemptRecord[];
  usedByExtra?: string[];
  promptSource?: PromptSource;
}): Promise<LeanImage> {
  const uploaded = await uploadImage({ key: opts.key, buffer: opts.buffer });
  await connectMongo();
  const Model = V2ImageModel();
  const prev = await Model.findOne({ key: opts.key }).lean();
  const cost_usd = (prev?.cost_usd ?? 0) + opts.costAdd;
  const version = (prev?.version ?? 0) + 1;
  const updated = await Model.findOneAndUpdate(
    { key: opts.key },
    {
      $set: {
        status: 'ready',
        url: uploaded.url,
        public_id: uploaded.public_id,
        cloudinary_version: uploaded.version,
        prompt: opts.prompt,
        spec: opts.spec,
        kind: opts.kind,
        type: opts.type,
        qa: opts.qa,
        cost_usd,
        version,
        reason: null,
        ...(opts.promptSource ? { prompt_source: opts.promptSource } : {}),
      },
      ...(opts.attempts?.length
        ? { $push: { attempts: { $each: opts.attempts } } }
        : {}),
      $unset: { generating_started_at: 1 },
      ...(opts.usedByExtra?.length
        ? { $addToSet: { used_by: { $each: opts.usedByExtra } } }
        : {}),
    },
    { returnDocument: 'after', upsert: true },
  );

  await denormalizeReadyImage({
    key: opts.key,
    url: uploaded.url,
    extraUsedBy: opts.usedByExtra,
  });

  await requeueBlockedWaitingOnSheet(opts.key);

  return toLean(updated!);
}

/** After a character sheet is ready, re-queue content blocked on that sheet. */
async function requeueBlockedWaitingOnSheet(key: string): Promise<void> {
  if (!isCharacterKey(key)) return;
  const characterId = characterIdFromKey(key);
  if (!characterId) return;
  await connectMongo();
  const Model = V2ImageModel();
  const filter = {
    status: 'blocked' as const,
    reason: 'no sheet',
    $or: [
      { 'spec.characters': characterId },
      ...(characterId === 'yassin'
        ? [{ 'spec.characters': 'learner' as const }]
        : []),
    ],
  };
  const res = await Model.updateMany(filter, {
    $set: { status: 'queued', reason: null },
    $unset: { generating_started_at: 1 },
  });
  if (res.modifiedCount > 0) {
    console.info(
      `[v2-images] re-queued ${res.modifiedCount} blocked images after sheet ${key}`,
    );
  }
}

async function markStatus(
  key: string,
  status: V2ImageStatus,
  opts: {
    reason?: string | null;
    costAdd?: number;
    qa?: unknown;
    prompt?: string;
    promptSource?: PromptSource;
    attempts?: ImageAttemptRecord[];
  },
): Promise<LeanImage> {
  await connectMongo();
  const Model = V2ImageModel();
  const prev = await Model.findOne({ key }).lean();
  const cost_usd = (prev?.cost_usd ?? 0) + (opts.costAdd ?? 0);
  const updated = await Model.findOneAndUpdate(
    { key },
    {
      $set: {
        status,
        reason: opts.reason ?? null,
        cost_usd,
        ...(opts.qa ? { qa: opts.qa } : {}),
        ...(opts.prompt ? { prompt: opts.prompt } : {}),
        ...(opts.promptSource ? { prompt_source: opts.promptSource } : {}),
      },
      ...(opts.attempts?.length
        ? { $push: { attempts: { $each: opts.attempts } } }
        : {}),
      $unset: { generating_started_at: 1 },
    },
    { returnDocument: 'after', upsert: true },
  );
  return toLean(updated!);
}

/**
 * Generate or regenerate a character reference sheet (high quality).
 * Uses generations when no sheet exists yet; edits when regenerating from existing.
 */
export async function generateCharacterSheet(
  characterId: string,
): Promise<GenerateOneResult> {
  if (!isRegistryCharacter(characterId)) {
    throw new Error(`Unknown character: ${characterId}`);
  }
  const key = characterImageKey(characterId);
  const claimed = await claimImageLock(key);
  if (!claimed) {
    const current = await ensureDoc(key);
    return { doc: current, skipped: true, reason: 'already generating/queued' };
  }

  const cache: RefCache = new Map();
  const prompt = characterBootstrapPrompt(characterId);
  const size = '1024x1024' as const;
  const quality: ImageQuality = 'high';
  let costAdd = 0;
  const attemptRecords: ImageAttemptRecord[] = [];

  try {
    let references: ImageRefInput[] | null = null;
    if (claimed.url) {
      try {
        const buf = await fetchEditRefBuffer(String(claimed.url), cache);
        references = [{ buffer: buf, filename: `${characterId}.png` }];
      } catch {
        references = null;
      }
    }

    let attempt = await runModelAttempt({ prompt, size, quality, references });
    costAdd += attempt.cost;
    const spec: ImageSpec = {
      type: 'object',
      subject: `${characterId} character reference sheet`,
      characters: [characterId],
      must_avoid: ['text', 'letters', 'numbers'],
    };
    let qa = await visionQa(attempt.buffer, { ...spec, characters: [] });
    attempt.attempt.qa_cost_usd = qa.cost_usd;
    attempt.attempt.qa_ok = qa.answers.no_text && qa.answers.style_ok;
    costAdd += qa.cost_usd;
    attemptRecords.push(attempt.attempt);

    const sheetOk = qa.answers.no_text && qa.answers.style_ok;
    if (!sheetOk) {
      attempt = await runModelAttempt({ prompt, size, quality, references });
      costAdd += attempt.cost;
      qa = await visionQa(attempt.buffer, { ...spec, characters: [] });
      attempt.attempt.qa_cost_usd = qa.cost_usd;
      attempt.attempt.qa_ok = qa.answers.no_text && qa.answers.style_ok;
      costAdd += qa.cost_usd;
      attemptRecords.push(attempt.attempt);
    }
    const ok = qa.answers.no_text && qa.answers.style_ok;
    if (!ok) {
      const uploaded = await uploadImage({ key, buffer: attempt.buffer });
      const doc = await markStatus(key, 'flagged', {
        reason: `vision QA failed: ${JSON.stringify(qa.answers)}`,
        costAdd,
        qa,
        prompt,
        attempts: attemptRecords,
      });
      await V2ImageModel().updateOne(
        { key },
        {
          $set: {
            url: uploaded.url,
            public_id: uploaded.public_id,
            cloudinary_version: uploaded.version,
            kind: 'character_ref',
            type: 'object',
            spec,
          },
        },
      );
      await requeueBlockedWaitingOnSheet(key);
      return { doc: { ...doc, url: uploaded.url }, skipped: false };
    }

    const doc = await finalizeReady({
      key,
      buffer: attempt.buffer,
      prompt,
      spec,
      kind: 'character_ref',
      type: 'object',
      qa: { ...qa, ok: true },
      costAdd,
      attempts: attemptRecords,
    });
    return { doc, skipped: false };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (attemptRecords.length) {
      await appendAttempts(key, attemptRecords);
    }
    const doc = await markStatus(key, 'failed', { reason: msg, costAdd });
    return { doc, skipped: false, reason: msg };
  }
}

/** Bootstrap or regenerate the global style anchor. */
export async function generateStyleAnchor(): Promise<GenerateOneResult> {
  const key = STYLE_ANCHOR_KEY;
  const claimed = await claimImageLock(key);
  if (!claimed) {
    return {
      doc: await ensureDoc(key),
      skipped: true,
      reason: 'already generating/queued',
    };
  }

  const cache: RefCache = new Map();
  const prompt = styleAnchorBootstrapPrompt();
  const size = '1024x1024' as const;
  const quality: ImageQuality = 'high';
  let costAdd = 0;
  const attemptRecords: ImageAttemptRecord[] = [];

  try {
    let references: ImageRefInput[] | null = null;
    if (claimed.url) {
      try {
        const buf = await fetchEditRefBuffer(String(claimed.url), cache);
        references = [{ buffer: buf, filename: 'style_anchor.png' }];
      } catch {
        references = null;
      }
    }
    let attempt = await runModelAttempt({ prompt, size, quality, references });
    costAdd += attempt.cost;
    const spec: ImageSpec = {
      type: 'object',
      subject: 'ceramic coffee cup style anchor',
      must_avoid: ['text', 'people'],
    };
    let qa = await visionQa(attempt.buffer, { ...spec, characters: [] });
    attempt.attempt.qa_cost_usd = qa.cost_usd;
    attempt.attempt.qa_ok = qa.answers.no_text && qa.answers.style_ok;
    costAdd += qa.cost_usd;
    attemptRecords.push(attempt.attempt);

    let ok = qa.answers.no_text && qa.answers.style_ok;
    if (!ok) {
      attempt = await runModelAttempt({ prompt, size, quality, references });
      costAdd += attempt.cost;
      qa = await visionQa(attempt.buffer, { ...spec, characters: [] });
      attempt.attempt.qa_cost_usd = qa.cost_usd;
      attempt.attempt.qa_ok = qa.answers.no_text && qa.answers.style_ok;
      costAdd += qa.cost_usd;
      attemptRecords.push(attempt.attempt);
      ok = qa.answers.no_text && qa.answers.style_ok;
    }
    if (!ok) {
      const uploaded = await uploadImage({ key, buffer: attempt.buffer });
      const doc = await markStatus(key, 'flagged', {
        reason: `vision QA failed: ${JSON.stringify(qa.answers)}`,
        costAdd,
        qa,
        prompt,
        attempts: attemptRecords,
      });
      await V2ImageModel().updateOne(
        { key },
        {
          $set: {
            url: uploaded.url,
            public_id: uploaded.public_id,
            kind: 'style_anchor',
            type: 'object',
            spec,
          },
        },
      );
      return { doc: { ...doc, url: uploaded.url }, skipped: false };
    }
    const doc = await finalizeReady({
      key,
      buffer: attempt.buffer,
      prompt,
      spec,
      kind: 'style_anchor',
      type: 'object',
      qa: { ...qa, ok: true },
      costAdd,
      attempts: attemptRecords,
    });
    return { doc, skipped: false };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (attemptRecords.length) {
      await appendAttempts(key, attemptRecords);
    }
    const doc = await markStatus(key, 'failed', { reason: msg, costAdd });
    return { doc, skipped: false, reason: msg };
  }
}

/**
 * Generate a content image (word, scene, …) from a spec.
 * Blocks when a required character sheet is missing.
 * When `scenePrompt` is set (authored/override), skips type templates.
 */
export async function generateContentImage(opts: {
  key: string;
  spec: ImageSpec;
  usedBy?: string[];
  quality?: ImageQuality;
  /** Override model (custom decks / job.input.model). */
  model?: string;
  /** Reclaim ready images and overwrite. */
  force?: boolean;
  /** Authored or override scene description (verbatim body). */
  scenePrompt?: string;
  promptSource?: PromptSource;
  ratio?: '1:1' | '4:3' | '16:9';
  /** Vocab-level flashcard: no second image call after QA fail (22 §5.0). */
  levelCard?: boolean;
}): Promise<GenerateOneResult> {
  const { key, spec } = opts;
  const promptSource: PromptSource =
    opts.promptSource ?? (opts.scenePrompt ? 'authored' : 'generated');
  const claimed = await claimImageLock(key, { force: opts.force });
  if (!claimed) {
    const current = await ensureDoc(key, { spec, kind: 'content', type: spec.type });
    return { doc: current, skipped: true, reason: 'already generating/queued' };
  }

  await V2ImageModel().updateOne(
    { key },
    {
      $set: {
        spec,
        kind: 'content',
        type: spec.type,
        prompt_source: promptSource,
      },
      ...(opts.usedBy?.length
        ? { $addToSet: { used_by: { $each: opts.usedBy } } }
        : {}),
    },
  );

  const chars = (spec.characters ?? []).map((id) =>
    id === 'learner' ? 'yassin' : id,
  );
  const uniqueChars = [...new Set(chars)];
  /** At most two sheets on the edits call (token cost); QA still uses full cast. */
  const sheetChars = uniqueChars.slice(0, MAX_SHEETS_PER_IMAGE);
  const cache: RefCache = new Map();
  let costAdd = 0;
  const attemptRecords: ImageAttemptRecord[] = [];
  const model = opts.model?.trim() || undefined;

  try {
    const references: ImageRefInput[] = [];

    if (spec.type === 'object') {
      const anchor = await getUsableObjectStyleAnchor();
      if (!anchor?.url) {
        const doc = await markStatus(key, 'blocked', {
          reason: 'no object style anchor',
        });
        return { doc, skipped: false, reason: 'no object style anchor' };
      }
      const buf = await fetchEditRefBuffer(String(anchor.url), cache);
      references.push({ buffer: buf, filename: 'style_anchor_object.png' });
    } else if (uniqueChars.length) {
      // Block if any named character lacks a sheet (even those beyond the 2-sheet cap).
      for (const id of uniqueChars) {
        const sheet = await getReadyCharacterSheet(id);
        if (!sheet?.url) {
          const reason = (await characterSheetHasLocalDevUrl(id))
            ? LOCAL_DEV_REF_REASON
            : 'no sheet';
          const doc = await markStatus(key, 'blocked', { reason });
          return { doc, skipped: false, reason };
        }
      }
      for (const id of sheetChars) {
        const sheet = await getReadyCharacterSheet(id);
        const buf = await fetchEditRefBuffer(String(sheet!.url), cache);
        references.push({ buffer: buf, filename: `${id}.png` });
      }
    } else {
      let anchor = await getUsableStyleAnchor();
      if (!anchor?.url) {
        if (await styleAnchorHasLocalDevUrl()) {
          const doc = await markStatus(key, 'blocked', {
            reason: LOCAL_DEV_REF_REASON,
          });
          return { doc, skipped: false, reason: LOCAL_DEV_REF_REASON };
        }
        const boot = await generateStyleAnchor();
        if (!boot.doc.url || urlUnusableAsRef(boot.doc.url)) {
          const doc = await markStatus(key, 'blocked', {
            reason: 'no style anchor',
          });
          return { doc, skipped: false, reason: 'no style anchor' };
        }
        anchor = boot.doc;
      }
      const buf = await fetchEditRefBuffer(String(anchor.url), cache);
      references.push({ buffer: buf, filename: 'style_anchor.png' });
    }

    const levelCard = Boolean(opts.levelCard);
    const digit = numberCardDigit(key);
    const allowDigits = Boolean(digit);
    let prompt = opts.scenePrompt?.trim()
      ? buildAuthoredImagePrompt({
          characters:
            spec.type === 'object'
              ? []
              : uniqueChars.length
                ? uniqueChars
                : spec.characters,
          prompt: opts.scenePrompt,
          kind: spec.type,
          theme: spec.theme,
          allowDigits,
          digit: digit ?? undefined,
        })
      : buildImagePrompt({
          ...spec,
          characters:
            spec.type === 'object'
              ? []
              : uniqueChars.length
                ? uniqueChars
                : spec.characters,
        });
    const sceneText = (spec.setting || spec.intent || '').trim();
    if (levelCard && sceneNeedsBlankTextLine(sceneText)) {
      prompt = `${prompt}\n${LEVEL_BLANK_TEXT_LINE}`;
    }
    // Level cards: keep 1:1 via ratio even when type is scene (22 §5.0).
    // Lesson sizes: unchanged — only scenePrompt uses sizeForRatio.
    const size = levelCard
      ? sizeForRatio(opts.ratio ?? '1:1')
      : opts.scenePrompt
        ? sizeForRatio(opts.ratio ?? undefined)
        : sizeForType(spec.type);
    const quality: ImageQuality =
      opts.quality ?? qualityForImageType(spec.type);
    const qaOpts = {
      ...(levelCard ? { levelCard: true as const } : {}),
      ...(allowDigits && digit
        ? { allowDigits: true as const, digit }
        : {}),
    };

    let attempt = await runModelAttempt({
      prompt,
      size,
      quality,
      references,
      model,
    });
    costAdd += attempt.cost;
    let qa = await visionQa(
      attempt.buffer,
      {
        ...spec,
        ...(allowDigits && digit
          ? { subject: `the numeral ${digit}`, intent: `the numeral ${digit}` }
          : {}),
        characters: uniqueChars,
      },
      qaOpts,
    );
    attempt.attempt.qa_cost_usd = qa.cost_usd;
    attempt.attempt.qa_ok = qa.ok;
    costAdd += qa.cost_usd;
    attemptRecords.push(attempt.attempt);

    const wordKind = isWordImageType(spec.type);
    const retry = shouldRetryImageAfterQa({ levelCard, wordKind, qa });

    if (retry) {
      attempt = await runModelAttempt({
        prompt,
        size,
        quality,
        references,
        model,
      });
      costAdd += attempt.cost;
      qa = await visionQa(
        attempt.buffer,
        {
          ...spec,
          ...(allowDigits && digit
            ? {
                subject: `the numeral ${digit}`,
                intent: `the numeral ${digit}`,
              }
            : {}),
          characters: uniqueChars,
        },
        qaOpts,
      );
      attempt.attempt.qa_cost_usd = qa.cost_usd;
      attempt.attempt.qa_ok = qa.ok;
      costAdd += qa.cost_usd;
      attemptRecords.push(attempt.attempt);
    }

    if (!qa.ok) {
      const uploaded = await uploadImage({ key, buffer: attempt.buffer });
      if (levelCard) {
        // 22 §11: QA fail stays ready with qa_note — never flagged / failures list.
        const qa_note = buildLevelCardQaNote(qa);
        const doc = await markStatus(key, 'ready', {
          reason: null,
          costAdd,
          qa,
          prompt,
          promptSource,
          attempts: attemptRecords,
        });
        await V2ImageModel().updateOne(
          { key },
          {
            $set: {
              url: uploaded.url,
              public_id: uploaded.public_id,
              cloudinary_version: uploaded.version,
              qa_note,
            },
            ...(opts.usedBy?.length
              ? { $addToSet: { used_by: { $each: opts.usedBy } } }
              : {}),
          },
        );
        await denormalizeReadyImage({
          key,
          url: uploaded.url,
          extraUsedBy: opts.usedBy,
        });
        return {
          doc: {
            ...doc,
            url: uploaded.url,
            public_id: uploaded.public_id,
            qa_note,
          },
          skipped: false,
        };
      }
      const doc = await markStatus(key, 'flagged', {
        reason: `vision QA failed: ${JSON.stringify(qa.answers)}`,
        costAdd,
        qa,
        prompt,
        promptSource,
        attempts: attemptRecords,
      });
      await V2ImageModel().updateOne(
        { key },
        {
          $set: {
            url: uploaded.url,
            public_id: uploaded.public_id,
            cloudinary_version: uploaded.version,
          },
          ...(opts.usedBy?.length
            ? { $addToSet: { used_by: { $each: opts.usedBy } } }
            : {}),
        },
      );
      await denormalizeReadyImage({
        key,
        url: uploaded.url,
        extraUsedBy: opts.usedBy,
      });
      return {
        doc: {
          ...doc,
          url: uploaded.url,
          public_id: uploaded.public_id,
        },
        skipped: false,
      };
    }

    const doc = await finalizeReady({
      key,
      buffer: attempt.buffer,
      prompt,
      spec: { ...spec, characters: uniqueChars },
      kind: 'content',
      type: spec.type,
      qa,
      costAdd,
      attempts: attemptRecords,
      usedByExtra: opts.usedBy,
      promptSource,
    });
    if (levelCard) {
      await V2ImageModel().updateOne(
        { key },
        { $unset: { qa_note: 1 } },
      );
    }
    return { doc, skipped: false };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (attemptRecords.length) {
      await appendAttempts(key, attemptRecords);
    }
    const doc = await markStatus(key, 'failed', {
      reason: msg,
      costAdd,
      promptSource,
    });
    return { doc, skipped: false, reason: msg };
  }
}

/** Upload a replacement / character sheet from bytes. */
export async function uploadImageBytes(opts: {
  key: string;
  buffer: Buffer;
  kind?: 'character_ref' | 'style_anchor' | 'content';
  spec?: ImageSpec;
}): Promise<LeanImage> {
  const uploaded = await uploadImage({ key: opts.key, buffer: opts.buffer });
  await connectMongo();
  const kind =
    opts.kind ??
    (isCharacterKey(opts.key)
      ? 'character_ref'
      : opts.key === STYLE_ANCHOR_KEY
        ? 'style_anchor'
        : 'content');
  const Model = V2ImageModel();
  const prev = await Model.findOne({ key: opts.key }).lean();
  const updated = await Model.findOneAndUpdate(
    { key: opts.key },
    {
      $set: {
        status: 'ready',
        url: uploaded.url,
        public_id: uploaded.public_id,
        cloudinary_version: uploaded.version,
        kind,
        version: (prev?.version ?? 0) + 1,
        reason: null,
        ...(opts.spec ? { spec: opts.spec } : {}),
      },
      $unset: { generating_started_at: 1 },
    },
    { upsert: true, returnDocument: 'after' },
  );
  await denormalizeReadyImage({ key: opts.key, url: uploaded.url });
  await requeueBlockedWaitingOnSheet(opts.key);
  return toLean(updated!);
}

export async function getImageByKey(key: string): Promise<LeanImage | null> {
  if (!mongoConfigured()) return null;
  await connectMongo();
  const doc = await V2ImageModel().findOne({ key }).lean();
  return doc ? toLean(doc as V2ImageDoc) : null;
}

export async function listCharacterImages(): Promise<LeanImage[]> {
  if (!mongoConfigured()) return [];
  await connectMongo();
  const keys = CHARACTER_IDS.map(characterImageKey);
  const docs = await V2ImageModel().find({ key: { $in: keys } }).lean();
  const byKey = new Map(docs.map((d) => [d.key, toLean(d as V2ImageDoc)]));
  return CHARACTER_IDS.map((id) => {
    const key = characterImageKey(id);
    return (
      byKey.get(key) ?? {
        key,
        kind: 'character_ref',
        status: 'missing' as const,
        cost_usd: 0,
        used_by: [],
      }
    );
  });
}

export { characterIdFromKey };
