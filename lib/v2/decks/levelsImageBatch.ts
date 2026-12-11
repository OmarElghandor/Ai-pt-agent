/**
 * Per-level scene image batches (21 §8.3 rev. 4).
 * Server-side drain — closing the admin page must not stop the job.
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { estimateImageCostUsd } from '@/lib/v2/images/pricing';
import {
  V2ImageModel,
  V2JobModel,
  V2LevelsImageBatchModel,
} from '@/lib/v2/mongo/models';
import { customDeckImageModelId } from './images';
import {
  LEVELS_SCENE_JOB_SOURCE,
  enqueueLevelsSceneImages,
  planLevelsSceneImages,
  type LevelsImageScope,
} from './levelsSceneEnqueue';
import {
  WORK_DECK_IMAGE_TIMEOUT_MS,
  WORK_DECK_SENTENCE_QUALITY,
  drainLevelsSceneStep,
} from './sentenceImages';

export type LevelsBatchLevel = 'A1' | 'A2' | 'B1';

export type LevelsBatchStatus = 'running' | 'paused' | 'done';

export const LEVEL_BATCH_BUSY_EG = 'فيه توليد شغال للمستوى ده';

const SECONDS_PER_IMAGE =
  Math.max(5, Math.round(WORK_DECK_IMAGE_TIMEOUT_MS / 1000));

export function isLevelsBatchLevel(raw: unknown): raw is LevelsBatchLevel {
  return raw === 'A1' || raw === 'A2' || raw === 'B1';
}

/** Env `LEVEL_IMAGES_CONCURRENCY`, default 3 (clamped 2–4). */
export function levelImagesConcurrency(
  env: NodeJS.ProcessEnv = process.env,
): number {
  const raw = env.LEVEL_IMAGES_CONCURRENCY?.trim();
  const n = raw ? Number(raw) : 3;
  if (!Number.isFinite(n)) return 3;
  return Math.min(4, Math.max(2, Math.floor(n)));
}

export function estimateLevelImageCostUsd(n: number): number {
  const unit = estimateImageCostUsd({
    model: customDeckImageModelId(),
    size: '1024x1024',
    quality: WORK_DECK_SENTENCE_QUALITY,
  });
  return Math.max(0, Math.floor(n)) * unit;
}

export function estimateLevelImageMinutes(
  n: number,
  concurrency = levelImagesConcurrency(),
): number {
  const count = Math.max(0, Math.floor(n));
  if (count === 0) return 0;
  const conc = Math.max(1, concurrency);
  return Math.max(1, Math.ceil((count * SECONDS_PER_IMAGE) / conc / 60));
}

/** Live progress line for the admin row (Arabic numerals ok from caller). */
export function formatLevelProgressLine(opts: {
  level: LevelsBatchLevel;
  done: number;
  total: number;
  failed: number;
  cost_usd: number;
}): string {
  const cost = opts.cost_usd.toFixed(2);
  return `${opts.level} · ${opts.done} من ${opts.total} · فشل ${opts.failed} · التكلفة لحد دلوقتي $${cost}`;
}

export function canStartLevelBatch(
  status: LevelsBatchStatus | null | undefined,
): boolean {
  return status !== 'running' && status !== 'paused';
}

export { sortLevelsDecksForImages } from './levelsImages';

export type LevelsBatchSnapshot = {
  level: LevelsBatchLevel;
  status: LevelsBatchStatus | null;
  total: number;
  done: number;
  failed: number;
  cost_usd: number;
  retry_pass: number;
  failed_keys: string[];
  progress_line: string | null;
  n_missing: number;
  estimate_usd: number;
  estimate_minutes: number;
  busy: boolean;
  busy_message_eg: string | null;
};

export async function getLevelBatchSnapshot(
  level: LevelsBatchLevel,
): Promise<LevelsBatchSnapshot> {
  const planned = await planLevelsSceneImages(level);
  const n_missing = planned?.plan.n_missing ?? 0;
  const estimate_usd = estimateLevelImageCostUsd(n_missing);
  const estimate_minutes = estimateLevelImageMinutes(n_missing);

  if (!mongoConfigured()) {
    return {
      level,
      status: null,
      total: n_missing,
      done: 0,
      failed: 0,
      cost_usd: 0,
      retry_pass: 0,
      failed_keys: [],
      progress_line: null,
      n_missing,
      estimate_usd,
      estimate_minutes,
      busy: false,
      busy_message_eg: null,
    };
  }

  await connectMongo();
  const batch = await V2LevelsImageBatchModel()
    .findOne({ level, status: { $in: ['running', 'paused'] } })
    .sort({ updatedAt: -1 })
    .lean();

  const doneBatch = !batch
    ? await V2LevelsImageBatchModel()
        .findOne({ level, status: 'done' })
        .sort({ updatedAt: -1 })
        .lean()
    : null;

  const active = batch ?? doneBatch;
  const status = (active?.status as LevelsBatchStatus | undefined) ?? null;
  const total = Number(active?.total ?? planned?.plan.keys.length ?? 0);
  const done = Number(active?.done ?? 0);
  const failed = Number(active?.failed ?? 0);
  const cost_usd = Number(active?.cost_usd ?? 0);
  const failed_keys = Array.isArray(active?.failed_keys)
    ? (active!.failed_keys as string[]).map(String)
    : [];
  const busy = status === 'running' || status === 'paused';

  return {
    level,
    status,
    total,
    done,
    failed,
    cost_usd,
    retry_pass: Number(active?.retry_pass ?? 0),
    failed_keys,
    progress_line: active
      ? formatLevelProgressLine({
          level,
          done,
          total,
          failed,
          cost_usd,
        })
      : null,
    n_missing,
    estimate_usd,
    estimate_minutes,
    busy,
    busy_message_eg: busy ? LEVEL_BATCH_BUSY_EG : null,
  };
}

export async function getAllLevelBatchSnapshots(): Promise<
  LevelsBatchSnapshot[]
> {
  return Promise.all([
    getLevelBatchSnapshot('A1'),
    getLevelBatchSnapshot('A2'),
    getLevelBatchSnapshot('B1'),
  ]);
}

/**
 * Start a server-side level job. Refuses if running/paused for that level.
 */
export async function startLevelImageBatch(level: LevelsBatchLevel): Promise<{
  ok: boolean;
  refused?: boolean;
  message_eg?: string;
  enqueued: number;
  n_missing: number;
  estimate_usd: number;
  estimate_minutes: number;
  batch_id?: string;
}> {
  if (!mongoConfigured()) {
    return {
      ok: false,
      enqueued: 0,
      n_missing: 0,
      estimate_usd: 0,
      estimate_minutes: 0,
      message_eg: 'MongoDB not configured',
    };
  }
  await connectMongo();

  const existing = await V2LevelsImageBatchModel()
    .findOne({ level, status: { $in: ['running', 'paused'] } })
    .lean();
  if (existing) {
    return {
      ok: false,
      refused: true,
      message_eg: LEVEL_BATCH_BUSY_EG,
      enqueued: 0,
      n_missing: 0,
      estimate_usd: 0,
      estimate_minutes: 0,
    };
  }

  const planned = await planLevelsSceneImages(level);
  const n_missing = planned?.plan.n_missing ?? 0;
  const estimate_usd = estimateLevelImageCostUsd(n_missing);
  const estimate_minutes = estimateLevelImageMinutes(n_missing);

  if (n_missing === 0) {
    return {
      ok: true,
      enqueued: 0,
      n_missing: 0,
      estimate_usd: 0,
      estimate_minutes: 0,
      message_eg: 'مفيش صور ناقصة للمستوى ده',
    };
  }

  const enq = await enqueueLevelsSceneImages(level);
  const totalKeys = planned?.plan.keys.length ?? enq.keys.length;
  const batch = await V2LevelsImageBatchModel().create({
    level,
    status: 'running',
    total: totalKeys,
    done: Math.max(0, totalKeys - n_missing),
    failed: 0,
    cost_usd: 0,
    retry_pass: 0,
    keys: planned?.plan.keys ?? enq.keys,
    failed_keys: [],
    started_at: new Date(),
  });

  return {
    ok: true,
    enqueued: enq.enqueued,
    n_missing,
    estimate_usd,
    estimate_minutes,
    batch_id: String(batch._id),
  };
}

export type StartAllLevelsSkipReason = 'busy' | 'nothing_missing' | 'error';

export type StartAllLevelsLevelResult = {
  level: LevelsBatchLevel;
  ok: boolean;
  refused?: boolean;
  started: boolean;
  skip_reason?: StartAllLevelsSkipReason;
  message_eg?: string;
  enqueued: number;
  n_missing: number;
  estimate_usd: number;
  estimate_minutes: number;
  batch_id?: string;
};

/**
 * Start A1+A2+B1 batches. Skips busy / empty levels; does not refuse the whole call
 * unless every level is busy and nothing starts (caller decides 409).
 */
export async function startAllLevelsImageBatches(): Promise<{
  ok: boolean;
  all_busy: boolean;
  levels: StartAllLevelsLevelResult[];
  started_levels: LevelsBatchLevel[];
  skipped: Array<{ level: LevelsBatchLevel; reason: StartAllLevelsSkipReason }>;
  enqueued: number;
  n_missing: number;
  estimate_usd: number;
  estimate_minutes: number;
  message_eg: string;
}> {
  const LEVELS: LevelsBatchLevel[] = ['A1', 'A2', 'B1'];
  const levels: StartAllLevelsLevelResult[] = [];
  const started_levels: LevelsBatchLevel[] = [];
  const skipped: Array<{
    level: LevelsBatchLevel;
    reason: StartAllLevelsSkipReason;
  }> = [];

  for (const level of LEVELS) {
    const r = await startLevelImageBatch(level);
    if (r.refused) {
      levels.push({
        level,
        ok: false,
        refused: true,
        started: false,
        skip_reason: 'busy',
        message_eg: r.message_eg,
        enqueued: 0,
        n_missing: 0,
        estimate_usd: 0,
        estimate_minutes: 0,
      });
      skipped.push({ level, reason: 'busy' });
      continue;
    }
    if (!r.ok) {
      levels.push({
        level,
        ok: false,
        started: false,
        skip_reason: 'error',
        message_eg: r.message_eg,
        enqueued: 0,
        n_missing: 0,
        estimate_usd: 0,
        estimate_minutes: 0,
      });
      skipped.push({ level, reason: 'error' });
      continue;
    }
    if (r.enqueued <= 0 || r.n_missing <= 0) {
      levels.push({
        level,
        ok: true,
        started: false,
        skip_reason: 'nothing_missing',
        message_eg: r.message_eg,
        enqueued: 0,
        n_missing: 0,
        estimate_usd: 0,
        estimate_minutes: 0,
      });
      skipped.push({ level, reason: 'nothing_missing' });
      continue;
    }
    levels.push({
      level,
      ok: true,
      started: true,
      enqueued: r.enqueued,
      n_missing: r.n_missing,
      estimate_usd: r.estimate_usd,
      estimate_minutes: r.estimate_minutes,
      batch_id: r.batch_id,
      message_eg: r.message_eg,
    });
    started_levels.push(level);
  }

  const startedRows = levels.filter((row) => row.started);
  const enqueued = startedRows.reduce((s, row) => s + row.enqueued, 0);
  const n_missing = startedRows.reduce((s, row) => s + row.n_missing, 0);
  const estimate_usd = startedRows.reduce((s, row) => s + row.estimate_usd, 0);
  const estimate_minutes = startedRows.reduce(
    (s, row) => s + row.estimate_minutes,
    0,
  );
  const all_busy =
    started_levels.length === 0 &&
    skipped.length > 0 &&
    skipped.every((s) => s.reason === 'busy');

  let message_eg: string;
  if (all_busy) {
    message_eg = LEVEL_BATCH_BUSY_EG;
  } else if (started_levels.length === 0) {
    message_eg = 'مفيش صور ناقصة للمستويات';
  } else {
    const parts = [`اتبدأ توليد ${started_levels.join(' · ')} (${n_missing})`];
    const busy = skipped.filter((s) => s.reason === 'busy').map((s) => s.level);
    if (busy.length) parts.push(`مشغول: ${busy.join(' · ')}`);
    message_eg = parts.join(' · ');
  }

  return {
    ok: started_levels.length > 0 || !all_busy,
    all_busy,
    levels,
    started_levels,
    skipped,
    enqueued,
    n_missing,
    estimate_usd,
    estimate_minutes,
    message_eg,
  };
}

export async function pauseLevelImageBatch(
  level: LevelsBatchLevel,
): Promise<{ ok: boolean; paused_jobs: number }> {
  if (!mongoConfigured()) return { ok: false, paused_jobs: 0 };
  await connectMongo();
  const batch = await V2LevelsImageBatchModel().findOne({
    level,
    status: 'running',
  });
  if (!batch) return { ok: false, paused_jobs: 0 };

  const res = await V2JobModel().updateMany(
    {
      kind: 'image',
      status: 'queued',
      'input.source': LEVELS_SCENE_JOB_SOURCE,
      'input.scope': level,
    },
    { $set: { status: 'paused', error: 'paused by admin' } },
  );
  batch.status = 'paused';
  await batch.save();
  return { ok: true, paused_jobs: res.modifiedCount ?? 0 };
}

export async function continueLevelImageBatch(
  level: LevelsBatchLevel,
): Promise<{ ok: boolean; resumed_jobs: number }> {
  if (!mongoConfigured()) return { ok: false, resumed_jobs: 0 };
  await connectMongo();
  const batch = await V2LevelsImageBatchModel().findOne({
    level,
    status: 'paused',
  });
  if (!batch) return { ok: false, resumed_jobs: 0 };

  const res = await V2JobModel().updateMany(
    {
      kind: 'image',
      status: 'paused',
      'input.source': LEVELS_SCENE_JOB_SOURCE,
      'input.scope': level,
    },
    { $set: { status: 'queued' }, $unset: { error: 1 } },
  );
  batch.status = 'running';
  await batch.save();
  return { ok: true, resumed_jobs: res.modifiedCount ?? 0 };
}

/**
 * Re-enqueue failed keys once. Second call while retry_pass≥1 lists them only.
 */
export async function retryFailedLevelImages(level: LevelsBatchLevel): Promise<{
  ok: boolean;
  retried: number;
  listed_only: boolean;
  failed_keys: string[];
  message_eg?: string;
}> {
  if (!mongoConfigured()) {
    return { ok: false, retried: 0, listed_only: false, failed_keys: [] };
  }
  await connectMongo();
  const batch = await V2LevelsImageBatchModel()
    .findOne({ level, status: { $in: ['running', 'paused', 'done'] } })
    .sort({ updatedAt: -1 });
  if (!batch) {
    return { ok: false, retried: 0, listed_only: false, failed_keys: [] };
  }

  const failedDocs = await V2ImageModel()
    .find({
      key: { $in: (batch.keys as string[]) ?? [] },
      status: 'failed',
    })
    .select({ key: 1 })
    .lean();
  const failed_keys = failedDocs.map((d) => String(d.key));

  if (Number(batch.retry_pass ?? 0) >= 1) {
    batch.failed_keys = failed_keys;
    batch.failed = failed_keys.length;
    await batch.save();
    return {
      ok: true,
      retried: 0,
      listed_only: true,
      failed_keys,
      message_eg: 'الفاشلة اتسجّلت — مفيش إعادة تانية تلقائي',
    };
  }

  let retried = 0;
  const model = customDeckImageModelId();
  const quality = WORK_DECK_SENTENCE_QUALITY;
  for (const key of failed_keys) {
    const open = await V2JobModel()
      .findOne({
        kind: 'image',
        status: { $in: ['queued', 'running'] },
        'input.key': key,
        'input.source': LEVELS_SCENE_JOB_SOURCE,
      })
      .select({ _id: 1 })
      .lean();
    if (open) continue;

    await V2ImageModel().updateOne(
      { key },
      { $set: { status: 'queued', reason: null } },
    );
    await V2JobModel().create({
      kind: 'image',
      status: 'queued',
      lesson_id: `levels.${level}`,
      day: 0,
      target_lang: 'pt-PT',
      version: 1,
      attempts: [],
      input: {
        key,
        scope: level,
        source: LEVELS_SCENE_JOB_SOURCE,
        manifest_source: 'scene',
        aspect: '1:1',
        quality,
        model,
        sentence_slot: 1,
        retry: true,
      },
    });
    retried += 1;
  }

  batch.retry_pass = 1;
  batch.status = 'running';
  batch.failed_keys = [];
  await batch.save();

  return { ok: true, retried, listed_only: false, failed_keys };
}

async function refreshBatchCounters(
  level: LevelsBatchLevel,
): Promise<{ done: number; failed: number; cost_usd: number; left: number }> {
  const batch = await V2LevelsImageBatchModel().findOne({
    level,
    status: { $in: ['running', 'paused'] },
  });
  if (!batch) {
    return { done: 0, failed: 0, cost_usd: 0, left: 0 };
  }
  const keys = (batch.keys as string[]) ?? [];
  if (!keys.length) {
    return {
      done: Number(batch.done ?? 0),
      failed: Number(batch.failed ?? 0),
      cost_usd: Number(batch.cost_usd ?? 0),
      left: 0,
    };
  }
  const imgs = await V2ImageModel()
    .find({ key: { $in: keys } })
    .select({ key: 1, status: 1, cost_usd: 1 })
    .lean();
  let done = 0;
  let failed = 0;
  let cost_usd = 0;
  const failed_keys: string[] = [];
  for (const img of imgs) {
    const st = String(img.status ?? '');
    cost_usd += Number(img.cost_usd ?? 0);
    if (st === 'ready') done += 1;
    else if (st === 'failed') {
      failed += 1;
      failed_keys.push(String(img.key));
    }
  }
  // Keys never written yet still count as not done.
  const known = new Set(imgs.map((d) => String(d.key)));
  for (const k of keys) {
    if (!known.has(k)) {
      // missing — not done
    }
  }
  const leftJobs = await V2JobModel().countDocuments({
    kind: 'image',
    status: { $in: ['queued', 'running', 'paused'] },
    'input.source': LEVELS_SCENE_JOB_SOURCE,
    'input.scope': level,
  });

  batch.done = done;
  batch.failed = failed;
  batch.cost_usd = cost_usd;
  batch.failed_keys = failed_keys;
  await batch.save();

  return { done, failed, cost_usd, left: leftJobs };
}

/**
 * Drain until idle or paused. Survives the HTTP response via `after()`.
 */
export async function drainLevelsSceneUntilIdle(opts: {
  level: LevelsBatchLevel;
  deadlineMs?: number;
  processJob?: (job: {
    id: string;
    key: string;
    input: Record<string, unknown>;
  }) => Promise<'ready' | 'failed' | 'skipped'>;
}): Promise<{ processed: number; done: boolean }> {
  if (!mongoConfigured()) return { processed: 0, done: true };
  await connectMongo();
  const concurrency = levelImagesConcurrency();
  const deadline = Date.now() + (opts.deadlineMs ?? 280_000);
  let processed = 0;

  while (Date.now() < deadline) {
    const batch = await V2LevelsImageBatchModel()
      .findOne({ level: opts.level })
      .sort({ updatedAt: -1 })
      .lean();
    if (!batch || batch.status === 'paused') {
      return { processed, done: false };
    }
    if (batch.status === 'done') {
      return { processed, done: true };
    }

    const step = await drainLevelsSceneStep({
      scope: opts.level,
      max: concurrency,
      processJob: opts.processJob,
    });
    processed += step.processed;
    const counters = await refreshBatchCounters(opts.level);

    if (step.done || (counters.left === 0 && step.left === 0)) {
      await V2LevelsImageBatchModel().updateOne(
        { _id: batch._id },
        {
          $set: {
            status: 'done',
            finished_at: new Date(),
            done: counters.done,
            failed: counters.failed,
            cost_usd: counters.cost_usd,
          },
        },
      );
      return { processed, done: true };
    }

    if (step.processed === 0) {
      // brief idle — avoid tight loop when jobs are still "running" elsewhere
      await new Promise((r) => setTimeout(r, 800));
      const again = await refreshBatchCounters(opts.level);
      if (again.left === 0) {
        await V2LevelsImageBatchModel().updateOne(
          { _id: batch._id, status: 'running' },
          {
            $set: {
              status: 'done',
              finished_at: new Date(),
              done: again.done,
              failed: again.failed,
              cost_usd: again.cost_usd,
            },
          },
        );
        return { processed, done: true };
      }
    }
  }

  return { processed, done: false };
}

/** Keep picker scopes working; levels batch uses A1|A2|B1 only. */
export function asLevelsImageScope(level: LevelsBatchLevel): LevelsImageScope {
  return level;
}

/** Open levels_scenes jobs for a scope (queued + running). */
export async function countLevelsScopeJobsLeft(scope: string): Promise<number> {
  if (!mongoConfigured()) return 0;
  await connectMongo();
  return V2JobModel().countDocuments({
    kind: 'image',
    status: { $in: ['queued', 'running'] },
    'input.source': LEVELS_SCENE_JOB_SOURCE,
    'input.scope': scope,
  });
}

/**
 * Drain deck/topic/picker scopes until idle. No level-batch document required.
 * Survives the HTTP response via `after()`.
 */
export async function drainLevelsScopeUntilIdle(opts: {
  scope: string;
  deadlineMs?: number;
  processJob?: (job: {
    id: string;
    key: string;
    input: Record<string, unknown>;
  }) => Promise<'ready' | 'failed' | 'skipped'>;
}): Promise<{ processed: number; done: boolean }> {
  if (!mongoConfigured()) return { processed: 0, done: true };
  await connectMongo();
  const concurrency = levelImagesConcurrency();
  const deadline = Date.now() + (opts.deadlineMs ?? 280_000);
  let processed = 0;

  while (Date.now() < deadline) {
    const step = await drainLevelsSceneStep({
      scope: opts.scope,
      max: concurrency,
      processJob: opts.processJob,
    });
    processed += step.processed;

    if (step.done || step.left === 0) {
      const left = await countLevelsScopeJobsLeft(opts.scope);
      if (left === 0) return { processed, done: true };
    }

    if (step.processed === 0) {
      await new Promise((r) => setTimeout(r, 800));
      const left = await countLevelsScopeJobsLeft(opts.scope);
      if (left === 0) return { processed, done: true };
    }
  }

  return { processed, done: false };
}

export const DECK_LEVEL_BATCH_BUSY_EG =
  'فيه توليد شغال لكل المستوى ده — استنى يخلّص أو وقّفه من مكتبة الصور';

/**
 * Enqueue missing scene images for one deck (or topic) and return estimates.
 * Caller starts `after(drainLevelsScopeUntilIdle)`. Refuses if that deck's
 * A1/A2/B1 level batch is running/paused.
 */
export async function startDeckImageGeneration(scope: string): Promise<{
  ok: boolean;
  refused?: boolean;
  message_eg?: string;
  scope: string;
  level: LevelsBatchLevel | null;
  enqueued: number;
  reused: number;
  n_missing: number;
  estimate_usd: number;
  estimate_minutes: number;
  keys: string[];
}> {
  const trimmed = scope.trim();
  if (!trimmed || isLevelsBatchLevel(trimmed)) {
    return {
      ok: false,
      refused: true,
      message_eg: 'استخدم start_level للمستوى كامل',
      scope: trimmed,
      level: null,
      enqueued: 0,
      reused: 0,
      n_missing: 0,
      estimate_usd: 0,
      estimate_minutes: 0,
      keys: [],
    };
  }

  const planned = await planLevelsSceneImages(trimmed);
  if (!planned) {
    return {
      ok: false,
      message_eg: 'المجموعة مش موجودة',
      scope: trimmed,
      level: null,
      enqueued: 0,
      reused: 0,
      n_missing: 0,
      estimate_usd: 0,
      estimate_minutes: 0,
      keys: [],
    };
  }

  // Infer level from deck key prefix (a1. / a2. / b1.) or first item load.
  let level: LevelsBatchLevel | null = null;
  const m = trimmed.match(/^([ab])(\d)\./i);
  if (m) {
    const letter = m[1]!.toLowerCase();
    const n = m[2];
    if (letter === 'a' && n === '1') level = 'A1';
    else if (letter === 'a' && n === '2') level = 'A2';
    else if (letter === 'b' && n === '1') level = 'B1';
  }

  if (level) {
    const snap = await getLevelBatchSnapshot(level);
    if (snap.busy || !canStartLevelBatch(snap.status)) {
      return {
        ok: false,
        refused: true,
        message_eg: snap.busy_message_eg ?? DECK_LEVEL_BATCH_BUSY_EG,
        scope: trimmed,
        level,
        enqueued: 0,
        reused: 0,
        n_missing: planned.plan.n_missing,
        estimate_usd: estimateLevelImageCostUsd(planned.plan.n_missing),
        estimate_minutes: estimateLevelImageMinutes(planned.plan.n_missing),
        keys: [],
      };
    }
  }

  const enqueued = await enqueueLevelsSceneImages(trimmed);
  const n_missing = enqueued.n_missing;
  return {
    ok: enqueued.ok,
    scope: enqueued.scope,
    level,
    enqueued: enqueued.enqueued,
    reused: enqueued.reused,
    n_missing,
    estimate_usd: estimateLevelImageCostUsd(n_missing),
    estimate_minutes: estimateLevelImageMinutes(n_missing),
    keys: enqueued.keys,
    message_eg:
      n_missing === 0
        ? 'مفيش صور ناقصة'
        : `ولّد صور المجموعة (${n_missing})`,
  };
}
