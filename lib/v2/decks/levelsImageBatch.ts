/**
 * Per-level scene image batches (21 §8.3 rev. 4).
 * Server-side drain — closing the admin page must not stop the job.
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { estimateImageCostUsd } from '@/lib/v2/images/pricing';
import {
  V2ImageFailureModel,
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
import { WORK_DECK_SENTENCE_QUALITY } from './sentenceImages';
import {
  LEVEL_IMAGES_DRAIN_LOCK_MS,
  LEVEL_IMAGES_TIMEOUT_MS_DEFAULT,
  drainLevelsImageJobsRolling,
} from './levelsImageDrain';

export type LevelsBatchLevel = 'A1' | 'A2' | 'B1' | 'work';

export type LevelsBatchStatus = 'running' | 'paused' | 'done';

export const LEVEL_BATCH_BUSY_EG = 'فيه توليد شغال للمستوى ده';

/** Work-deck batch busy (same queue, Arabic label). */
export const WORK_BATCH_BUSY_EG = 'فيه توليد شغال لكروت الشغل';

/** Paused batch — not actively generating; resume via كمّل. */
export const LEVEL_BATCH_PAUSED_EG =
  'موقوف — كمّل من مكتبة الصور';

/** Header for the internal continue route (22 §9). */
export const LEVEL_IMAGES_CONTINUE_HEADER = 'x-level-images-continue-secret';

const SECONDS_PER_IMAGE = Math.max(
  5,
  Math.round(LEVEL_IMAGES_TIMEOUT_MS_DEFAULT / 1000),
);

export function isLevelsBatchLevel(raw: unknown): raw is LevelsBatchLevel {
  return (
    raw === 'A1' || raw === 'A2' || raw === 'B1' || raw === 'work'
  );
}

/** CEFR levels only — exclude work from start_all_levels. */
export function isCefrLevelsBatchLevel(
  raw: unknown,
): raw is Exclude<LevelsBatchLevel, 'work'> {
  return raw === 'A1' || raw === 'A2' || raw === 'B1';
}

export function batchBusyMessageEg(level: LevelsBatchLevel): string {
  return level === 'work' ? WORK_BATCH_BUSY_EG : LEVEL_BATCH_BUSY_EG;
}

/**
 * Env `LEVEL_IMAGES_CONCURRENCY` (or legacy `LEVEL_IMAGE_CONCURRENCY`),
 * default 5 (clamped 2–10). 22 §9 Q3.
 */
export function levelImagesConcurrency(
  env: NodeJS.ProcessEnv = process.env,
): number {
  const raw =
    env.LEVEL_IMAGES_CONCURRENCY?.trim() ||
    env.LEVEL_IMAGE_CONCURRENCY?.trim();
  const n = raw ? Number(raw) : 5;
  if (!Number.isFinite(n)) return 5;
  return Math.min(10, Math.max(2, Math.floor(n)));
}

/** Env `LEVEL_IMAGES_DRAIN_DEADLINE_MS`, default 200000 (22 §9). */
export function levelImagesDrainDeadlineMs(
  env: NodeJS.ProcessEnv = process.env,
): number {
  const raw = env.LEVEL_IMAGES_DRAIN_DEADLINE_MS?.trim();
  const n = raw ? Number(raw) : 200_000;
  if (!Number.isFinite(n) || n < 30_000) return 200_000;
  return Math.floor(n);
}

/** Env `LEVEL_IMAGES_TIMEOUT_MS`, default 60000 (level/deck only). */
export function levelImagesTimeoutMs(
  env: NodeJS.ProcessEnv = process.env,
): number {
  const raw = env.LEVEL_IMAGES_TIMEOUT_MS?.trim();
  const n = raw ? Number(raw) : LEVEL_IMAGES_TIMEOUT_MS_DEFAULT;
  if (!Number.isFinite(n) || n < 5_000) return LEVEL_IMAGES_TIMEOUT_MS_DEFAULT;
  return Math.floor(n);
}

/** Page/cron backup: kick continue when lock is this old (22 §9). */
export const LEVEL_IMAGES_STALE_LOCK_MS = 2 * 60 * 1000;

/** No finished image job in this window → treat a stale-lock run as stalled. */
export const LEVEL_IMAGES_NO_PROGRESS_MS = 5 * 60 * 1000;

/**
 * after() never cleared pending_enqueue — treat as abandoned enqueue.
 * Safety net only; not a delay before generate.
 */
export const LEVEL_IMAGES_PENDING_ENQUEUE_MAX_MS = 5 * 60 * 1000;

export const LEVEL_BATCH_STALLED_EG = 'واقف · كمّل';

export function isDrainLockStale(
  draining_until: Date | string | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (draining_until == null) return true;
  const t =
    typeof draining_until === 'string'
      ? Date.parse(draining_until)
      : draining_until.getTime();
  if (!Number.isFinite(t)) return true;
  return nowMs - t >= LEVEL_IMAGES_STALE_LOCK_MS;
}

/**
 * Running batch whose drain died: lock older than 2m and no job finished in 5m.
 */
export function isLevelsBatchStalled(opts: {
  status: LevelsBatchStatus | null | undefined;
  draining_until: Date | string | null | undefined;
  /** Latest finished_at of a real image job, or null if none. */
  last_finished_at: Date | string | null | undefined;
  nowMs?: number;
}): boolean {
  if (opts.status !== 'running') return false;
  const now = opts.nowMs ?? Date.now();
  if (!isDrainLockStale(opts.draining_until, now)) return false;
  if (opts.last_finished_at == null) return true;
  const fin =
    typeof opts.last_finished_at === 'string'
      ? Date.parse(opts.last_finished_at)
      : opts.last_finished_at.getTime();
  if (!Number.isFinite(fin)) return true;
  return now - fin >= LEVEL_IMAGES_NO_PROGRESS_MS;
}

/** True when after() never cleared pending_enqueue within the grace window. */
export function isEnqueueAbandoned(opts: {
  pending_enqueue?: boolean | null;
  started_at?: Date | string | null;
  nowMs?: number;
}): boolean {
  if (!opts.pending_enqueue) return false;
  const started =
    opts.started_at == null ? NaN : Date.parse(String(opts.started_at));
  if (!Number.isFinite(started)) return true;
  return (
    (opts.nowMs ?? Date.now()) - started >= LEVEL_IMAGES_PENDING_ENQUEUE_MAX_MS
  );
}

/**
 * Running batch with no open jobs but unfinished counters — enqueue never ran
 * (or was killed). Needs re-enqueue + drain, not drain-only continue.
 */
export function isOrphanedIncompleteBatch(opts: {
  status: LevelsBatchStatus | null | undefined;
  jobs_left: number;
  done: number;
  failed: number;
  total: number;
  draining_until?: Date | string | null | undefined;
  nowMs?: number;
  /** Default true: only after drain lock is stale (or missing). */
  requireStaleLock?: boolean;
  pending_enqueue?: boolean | null;
  started_at?: Date | string | null;
}): boolean {
  if (opts.status !== 'running') return false;
  if (opts.jobs_left > 0) return false;
  if (opts.total <= 0) return false;
  if (opts.done + opts.failed >= opts.total) return false;
  // Enqueue still expected — not orphan yet (unless abandoned).
  if (
    opts.pending_enqueue &&
    !isEnqueueAbandoned({
      pending_enqueue: true,
      started_at: opts.started_at,
      nowMs: opts.nowMs,
    })
  ) {
    return false;
  }
  if (
    isEnqueueAbandoned({
      pending_enqueue: opts.pending_enqueue,
      started_at: opts.started_at,
      nowMs: opts.nowMs,
    })
  ) {
    return true;
  }
  if (opts.requireStaleLock === false) return true;
  return isDrainLockStale(opts.draining_until, opts.nowMs ?? Date.now());
}

export function shouldKickLevelsContinue(opts: {
  status: LevelsBatchStatus | null | undefined;
  jobs_left: number;
  draining_until: Date | string | null | undefined;
  /** When jobs_left is 0, pass counters so orphaned batches can be kicked. */
  done?: number;
  failed?: number;
  total?: number;
  nowMs?: number;
  pending_enqueue?: boolean | null;
  started_at?: Date | string | null;
}): boolean {
  if (opts.status !== 'running') return false;
  if (
    isEnqueueAbandoned({
      pending_enqueue: opts.pending_enqueue,
      started_at: opts.started_at,
      nowMs: opts.nowMs,
    })
  ) {
    return true;
  }
  if (!isDrainLockStale(opts.draining_until, opts.nowMs ?? Date.now())) {
    return false;
  }
  if (opts.jobs_left > 0) return true;
  return isOrphanedIncompleteBatch({
    status: opts.status,
    jobs_left: opts.jobs_left,
    done: opts.done ?? 0,
    failed: opts.failed ?? 0,
    total: opts.total ?? 0,
    draining_until: opts.draining_until,
    nowMs: opts.nowMs,
    pending_enqueue: opts.pending_enqueue,
    started_at: opts.started_at,
    requireStaleLock: false,
  });
}

/** Latest finished_at for a real levels_scenes job (excludes drain_lock sentinels). */
export async function latestLevelsScopeJobFinishedAt(
  scope: string,
): Promise<Date | null> {
  if (!mongoConfigured()) return null;
  await connectMongo();
  const doc = await V2JobModel()
    .findOne({
      kind: 'image',
      status: { $in: ['done', 'failed'] },
      'input.source': LEVELS_SCENE_JOB_SOURCE,
      'input.scope': scope,
      'input.drain_lock': { $ne: true },
      finished_at: { $exists: true, $ne: null },
    })
    .sort({ finished_at: -1 })
    .select({ finished_at: 1 })
    .lean();
  const raw = doc?.finished_at;
  return raw ? new Date(raw as Date) : null;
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
  const label = opts.level === 'work' ? 'الشغل' : opts.level;
  return `${label} · ${opts.done} من ${opts.total} · فشل ${opts.failed} · التكلفة لحد دلوقتي $${cost}`;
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
  /** All scene keys in scope (for «أعد توليد الكل»). */
  n_total: number;
  estimate_usd: number;
  estimate_minutes: number;
  /** Cost/time if forcing every key including ready. */
  force_estimate_usd: number;
  force_estimate_minutes: number;
  busy: boolean;
  busy_message_eg: string | null;
  /** Open queued+running jobs for this level scope. */
  jobs_left: number;
  /** Drain lock expiry (ISO); null when no active drain. */
  draining_until: string | null;
  /** after() still enqueuing (not a long mutex). */
  pending_enqueue: boolean;
  /** Force flag persisted on the running batch. */
  force: boolean;
  started_at: string | null;
  /** Drain died / enqueue abandoned — show «واقف · كمّل». */
  stalled: boolean;
  stalled_message_eg: string | null;
};

export async function getLevelBatchSnapshot(
  level: LevelsBatchLevel,
): Promise<LevelsBatchSnapshot> {
  const planned = await planLevelsSceneImages(level);
  const n_missing = planned?.plan.n_missing ?? 0;
  const n_total = planned?.plan.keys.length ?? 0;
  const estimate_usd = estimateLevelImageCostUsd(n_missing);
  const estimate_minutes = estimateLevelImageMinutes(n_missing);
  const force_estimate_usd = estimateLevelImageCostUsd(n_total);
  const force_estimate_minutes = estimateLevelImageMinutes(n_total);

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
      n_total,
      estimate_usd,
      estimate_minutes,
      force_estimate_usd,
      force_estimate_minutes,
      busy: false,
      busy_message_eg: null,
      jobs_left: 0,
      draining_until: null,
      pending_enqueue: false,
      force: false,
      started_at: null,
      stalled: false,
      stalled_message_eg: null,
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
  // UI “busy / شغال” = actively running only. Paused still blocks new starts
  // via canStartLevelBatch(status), but must not keep the admin chrome dimmed.
  const busy = status === 'running';
  const jobs_left = await countLevelsScopeJobsLeft(level);
  const drainingRaw = (active as { draining_until?: Date } | null)
    ?.draining_until;
  const draining_until = drainingRaw
    ? new Date(drainingRaw).toISOString()
    : null;
  const pending_enqueue = Boolean(
    (active as { pending_enqueue?: boolean } | null)?.pending_enqueue,
  );
  const forceFlag = Boolean(
    (active as { force?: boolean } | null)?.force,
  );
  const startedRaw = (active as { started_at?: Date } | null)?.started_at;
  const started_at = startedRaw ? new Date(startedRaw).toISOString() : null;
  const last_finished_at = await latestLevelsScopeJobFinishedAt(level);
  const drainStalled = isLevelsBatchStalled({
    status,
    draining_until,
    last_finished_at,
  });
  const orphaned = isOrphanedIncompleteBatch({
    status,
    jobs_left,
    done,
    failed,
    total,
    draining_until,
    pending_enqueue,
    started_at,
  });
  const abandoned = isEnqueueAbandoned({
    pending_enqueue,
    started_at,
  });
  const stalled = drainStalled || orphaned || abandoned;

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
    n_total,
    estimate_usd,
    estimate_minutes,
    force_estimate_usd,
    force_estimate_minutes,
    busy,
    busy_message_eg: busy
      ? stalled
        ? LEVEL_BATCH_STALLED_EG
        : batchBusyMessageEg(level)
      : status === 'paused'
        ? LEVEL_BATCH_PAUSED_EG
        : null,
    jobs_left,
    draining_until,
    pending_enqueue,
    force: forceFlag,
    started_at,
    stalled,
    stalled_message_eg: stalled ? LEVEL_BATCH_STALLED_EG : null,
  };
}

export async function getAllLevelBatchSnapshots(): Promise<
  LevelsBatchSnapshot[]
> {
  return Promise.all([
    getLevelBatchSnapshot('A1'),
    getLevelBatchSnapshot('A2'),
    getLevelBatchSnapshot('B1'),
    getLevelBatchSnapshot('work'),
  ]);
}

/**
 * Start a server-side level job. Refuses if running/paused for that level.
 * Creates the batch immediately and returns; caller must enqueue in `after()`
 * via `pending_enqueue` so large levels (A2/B1) do not time out the HTTP response.
 * Pass `force: true` to regenerate every key including ready ones.
 */
export async function startLevelImageBatch(
  level: LevelsBatchLevel,
  opts?: { force?: boolean },
): Promise<{
  ok: boolean;
  refused?: boolean;
  message_eg?: string;
  /** Always 0 here — enqueue runs after the HTTP response. */
  enqueued: number;
  n_missing: number;
  estimate_usd: number;
  estimate_minutes: number;
  batch_id?: string;
  force?: boolean;
  /** Caller should `enqueueLevelsSceneImages` then drain in `after()`. */
  pending_enqueue: boolean;
}> {
  const force = Boolean(opts?.force);
  if (!mongoConfigured()) {
    return {
      ok: false,
      enqueued: 0,
      n_missing: 0,
      estimate_usd: 0,
      estimate_minutes: 0,
      force,
      pending_enqueue: false,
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
      message_eg: batchBusyMessageEg(level),
      enqueued: 0,
      n_missing: 0,
      estimate_usd: 0,
      estimate_minutes: 0,
      force,
      pending_enqueue: false,
    };
  }

  const planned = await planLevelsSceneImages(level, { force });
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
      force,
      pending_enqueue: false,
      message_eg: force
        ? level === 'work'
          ? 'مفيش مفاتيح صور لكروت الشغل'
          : 'مفيش مفاتيح صور للمستوى ده'
        : level === 'work'
          ? 'مفيش صور ناقصة لكروت الشغل'
          : 'مفيش صور ناقصة للمستوى ده',
    };
  }

  const keys = planned?.plan.keys ?? [];
  const totalKeys = force ? n_missing : keys.length;
  // No long draining_until on create — enqueue+drain start immediately in after().
  // pending_enqueue tracks handoff; short drain lease is set only while draining.
  const batch = await V2LevelsImageBatchModel().create({
    level,
    status: 'running',
    total: totalKeys,
    done: force ? 0 : Math.max(0, totalKeys - n_missing),
    failed: 0,
    cost_usd: 0,
    retry_pass: 0,
    keys: force ? planned?.plan.to_generate.map((r) => r.key) ?? keys : keys,
    failed_keys: [],
    pending_enqueue: true,
    force,
    started_at: new Date(),
  });

  return {
    ok: true,
    enqueued: 0,
    n_missing,
    estimate_usd,
    force,
    estimate_minutes,
    batch_id: String(batch._id),
    pending_enqueue: true,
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
  pending_enqueue?: boolean;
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
    if (!r.pending_enqueue || r.n_missing <= 0 || !r.batch_id) {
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
        pending_enqueue: false,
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
      pending_enqueue: true,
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

/** Absolute URL base for the continue self-kick (22 §9). */
export function levelsImagesPublicBaseUrl(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const raw =
    env.BETTER_AUTH_URL?.trim() ||
    (env.VERCEL_URL?.trim() ? `https://${env.VERCEL_URL.trim()}` : '') ||
    env.NEXT_PUBLIC_APP_URL?.trim() ||
    '';
  return raw.replace(/\/$/, '');
}

/**
 * POST /api/v2/admin/levels/images/continue with the continue secret.
 * Injectable `fetchImpl` for tests.
 */
export async function requestLevelsImagesContinue(opts: {
  level?: LevelsBatchLevel;
  scope?: string;
  fetchImpl?: typeof fetch;
  env?: NodeJS.ProcessEnv;
}): Promise<{ ok: boolean; skipped?: boolean; status?: number }> {
  const env = opts.env ?? process.env;
  const secret = env.LEVEL_IMAGES_CONTINUE_SECRET?.trim();
  const base = levelsImagesPublicBaseUrl(env);
  if (!secret || !base) {
    console.warn(
      '[v2-levels-images] continue skipped: missing LEVEL_IMAGES_CONTINUE_SECRET or base URL',
    );
    return { ok: false, skipped: true };
  }
  const body: { level?: string; scope?: string } = {};
  if (opts.level) body.level = opts.level;
  if (opts.scope) body.scope = opts.scope;
  const fetchFn = opts.fetchImpl ?? fetch;
  try {
    const res = await fetchFn(`${base}/api/v2/admin/levels/images/continue`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        [LEVEL_IMAGES_CONTINUE_HEADER]: secret,
      },
      body: JSON.stringify(body),
    });
    return { ok: res.ok, status: res.status };
  } catch (err) {
    console.error(
      '[v2-levels-images] continue request failed',
      err instanceof Error ? err.message : err,
    );
    return { ok: false };
  }
}

export async function tryAcquireBatchDrainLock(
  level: LevelsBatchLevel,
  nowMs = Date.now(),
): Promise<{ acquired: boolean; batchId?: string }> {
  if (!mongoConfigured()) return { acquired: false };
  await connectMongo();
  const until = new Date(nowMs + LEVEL_IMAGES_DRAIN_LOCK_MS);
  const now = new Date(nowMs);
  const updated = await V2LevelsImageBatchModel().findOneAndUpdate(
    {
      level,
      status: 'running',
      $or: [
        { draining_until: { $exists: false } },
        { draining_until: null },
        { draining_until: { $lte: now } },
      ],
    },
    { $set: { draining_until: until } },
    { sort: { updatedAt: -1 }, returnDocument: 'after' },
  );
  if (!updated) return { acquired: false };
  return { acquired: true, batchId: String(updated._id) };
}

export async function renewBatchDrainLock(
  level: LevelsBatchLevel,
  nowMs = Date.now(),
): Promise<boolean> {
  if (!mongoConfigured()) return false;
  await connectMongo();
  const until = new Date(nowMs + LEVEL_IMAGES_DRAIN_LOCK_MS);
  const res = await V2LevelsImageBatchModel().updateOne(
    { level, status: 'running' },
    { $set: { draining_until: until } },
  );
  return (res.modifiedCount ?? 0) > 0 || (res.matchedCount ?? 0) > 0;
}

/**
 * Clear drain lock on the latest active batch only.
 * Never touch `done` rows — updateOne without sort used to hit a done doc and
 * leave the running batch’s lock in place (الشغل stuck with jobs queued).
 */
export async function releaseBatchDrainLock(
  level: LevelsBatchLevel,
): Promise<void> {
  if (!mongoConfigured()) return;
  await connectMongo();
  await V2LevelsImageBatchModel().findOneAndUpdate(
    { level, status: { $in: ['running', 'paused'] } },
    { $unset: { draining_until: 1 } },
    { sort: { updatedAt: -1 } },
  );
}

export async function clearLevelBatchPendingEnqueue(
  level: LevelsBatchLevel,
): Promise<void> {
  if (!mongoConfigured()) return;
  await connectMongo();
  await V2LevelsImageBatchModel().updateOne(
    { level, status: 'running' },
    { $set: { pending_enqueue: false } },
  );
}

export async function runningLevelBatchForce(
  level: LevelsBatchLevel,
): Promise<boolean> {
  if (!mongoConfigured()) return false;
  await connectMongo();
  const doc = await V2LevelsImageBatchModel()
    .findOne({ level, status: 'running' })
    .select({ force: 1 })
    .sort({ updatedAt: -1 })
    .lean();
  return Boolean((doc as { force?: boolean } | null)?.force);
}

/**
 * Sole after()-entry for start/continue orphan: enqueue → clear pending →
 * release lock → drain immediately (no +30m wait).
 */
export async function runLevelImageBatchHandoff(
  level: LevelsBatchLevel,
  opts?: { force?: boolean },
): Promise<DrainUntilIdleResult> {
  const force =
    opts?.force !== undefined
      ? Boolean(opts.force)
      : await runningLevelBatchForce(level);
  try {
    await enqueueLevelsSceneImages(level, { force });
  } finally {
    await clearLevelBatchPendingEnqueue(level);
    await releaseBatchDrainLock(level);
  }
  return drainLevelsSceneUntilIdle({ level, handoffFromEnqueue: true });
}

/** Deck-scope advisory lock via a sentinel v2_jobs row (no new table). */
export async function tryAcquireScopeDrainLock(
  scope: string,
  nowMs = Date.now(),
): Promise<boolean> {
  if (!mongoConfigured()) return false;
  await connectMongo();
  const until = new Date(nowMs + LEVEL_IMAGES_DRAIN_LOCK_MS);
  const now = new Date(nowMs);
  const existing = await V2JobModel()
    .findOne({
      kind: 'image',
      'input.source': LEVELS_SCENE_JOB_SOURCE,
      'input.scope': scope,
      'input.drain_lock': true,
      status: 'running',
      lease_expires_at: { $gt: now },
    })
    .select({ _id: 1 })
    .lean();
  if (existing) return false;

  await V2JobModel().findOneAndUpdate(
    {
      kind: 'image',
      'input.source': LEVELS_SCENE_JOB_SOURCE,
      'input.scope': scope,
      'input.drain_lock': true,
    },
    {
      $set: {
        kind: 'image',
        status: 'running',
        lesson_id: `levels.${scope}.drain_lock`,
        day: 0,
        target_lang: 'pt-PT',
        version: 1,
        worker_id: `drain-lock-${process.pid}`,
        lease_expires_at: until,
        input: {
          source: LEVELS_SCENE_JOB_SOURCE,
          scope,
          drain_lock: true,
          key: `__drain_lock__.${scope}`,
        },
        attempts: [],
      },
    },
    { upsert: true, returnDocument: 'after' },
  );
  return true;
}

export async function renewScopeDrainLock(
  scope: string,
  nowMs = Date.now(),
): Promise<void> {
  if (!mongoConfigured()) return;
  await connectMongo();
  const until = new Date(nowMs + LEVEL_IMAGES_DRAIN_LOCK_MS);
  await V2JobModel().updateOne(
    {
      kind: 'image',
      'input.source': LEVELS_SCENE_JOB_SOURCE,
      'input.scope': scope,
      'input.drain_lock': true,
    },
    { $set: { lease_expires_at: until, status: 'running' } },
  );
}

export async function releaseScopeDrainLock(scope: string): Promise<void> {
  if (!mongoConfigured()) return;
  await connectMongo();
  await V2JobModel().updateOne(
    {
      kind: 'image',
      'input.source': LEVELS_SCENE_JOB_SOURCE,
      'input.scope': scope,
      'input.drain_lock': true,
    },
    {
      $set: { status: 'done', finished_at: new Date() },
      $unset: { worker_id: 1, lease_expires_at: 1 },
    },
  );
}

export type DrainUntilIdleResult = {
  processed: number;
  done: boolean;
  locked?: boolean;
  continued?: boolean;
};

/**
 * Drain until idle or paused. Survives the HTTP response via `after()`.
 * Rolling pool + claim deadline; self-continues when jobs remain (22 §9).
 */
export async function drainLevelsSceneUntilIdle(opts: {
  level: LevelsBatchLevel;
  deadlineMs?: number;
  processJob?: (job: {
    id: string;
    key: string;
    input: Record<string, unknown>;
  }) => Promise<'ready' | 'failed' | 'skipped'>;
  now?: () => number;
  requestContinue?: typeof requestLevelsImagesContinue;
  /** Skip lock acquire (tests). */
  skipLock?: boolean;
  /** Test inject: return false to simulate a fresh lock held by another drain. */
  tryAcquireLock?: () => Promise<boolean>;
  /** Test inject for self-heal when acquire fails but jobs remain. */
  releaseLock?: () => Promise<void>;
  /** Test inject: open jobs for this level (self-heal gate). */
  countJobsLeft?: () => Promise<number>;
  /**
   * After enqueue handoff: take the short drain lease without competing
   * with ourselves (generate immediately).
   */
  handoffFromEnqueue?: boolean;
  /**
   * Test / override: batch status + jobs left without Mongo.
   * When set, skips Mongo batch reads and drives continue from these values.
   */
  batchState?: {
    status: LevelsBatchStatus;
    jobs_left: number;
  };
  /** Test inject for the rolling step. */
  rollingDrain?: typeof drainLevelsImageJobsRolling;
}): Promise<DrainUntilIdleResult> {
  if (!mongoConfigured() && !opts.processJob && !opts.rollingDrain && !opts.batchState) {
    return { processed: 0, done: true };
  }
  if (mongoConfigured() && !opts.batchState && !opts.tryAcquireLock) {
    await connectMongo();
  }

  const nowFn = opts.now ?? Date.now;
  if (opts.handoffFromEnqueue && !opts.skipLock && !opts.batchState) {
    if (mongoConfigured()) {
      await renewBatchDrainLock(opts.level, nowFn());
    }
  } else if (!opts.skipLock && (!opts.batchState || opts.tryAcquireLock)) {
    // batchState alone skips the lock (pure unit tests). tryAcquireLock forces
    // the acquire/self-heal path even when batchState drives the rest.
    const acquire = async () =>
      opts.tryAcquireLock
        ? await opts.tryAcquireLock()
        : (await tryAcquireBatchDrainLock(opts.level, nowFn())).acquired;
    let acquired = await acquire();
    if (!acquired) {
      const left = opts.countJobsLeft
        ? await opts.countJobsLeft()
        : mongoConfigured()
          ? await countLevelsScopeJobsLeft(opts.level)
          : 0;
      let orphanish = left > 0;
      if (!orphanish && mongoConfigured() && !opts.batchState) {
        const batch = await V2LevelsImageBatchModel()
          .findOne({ level: opts.level, status: 'running' })
          .sort({ updatedAt: -1 })
          .lean();
        if (batch) {
          orphanish = isOrphanedIncompleteBatch({
            status: 'running',
            jobs_left: left,
            done: Number(batch.done ?? 0),
            failed: Number(batch.failed ?? 0),
            total: Number(batch.total ?? 0),
            draining_until: (batch as { draining_until?: Date }).draining_until,
            pending_enqueue: Boolean(
              (batch as { pending_enqueue?: boolean }).pending_enqueue,
            ),
            started_at: (batch as { started_at?: Date }).started_at ?? null,
            requireStaleLock: false,
            nowMs: nowFn(),
          });
        }
      }
      if (orphanish) {
        if (opts.releaseLock) {
          await opts.releaseLock();
        } else if (mongoConfigured()) {
          await releaseBatchDrainLock(opts.level);
        }
        acquired = await acquire();
      }
      if (!acquired) {
        if (orphanish) {
          const req = opts.requestContinue ?? requestLevelsImagesContinue;
          await req({ level: opts.level });
          return { processed: 0, done: false, locked: true, continued: true };
        }
        return { processed: 0, done: false, locked: true };
      }
    }
  }

  const concurrency = levelImagesConcurrency();
  const timeoutMs = levelImagesTimeoutMs();
  const windowMs = opts.deadlineMs ?? levelImagesDrainDeadlineMs();
  const claimDeadlineMs = nowFn() + windowMs;
  let processed = 0;
  let shouldContinue = false;

  try {
    const status =
      opts.batchState?.status ??
      (mongoConfigured()
        ? ((
            await V2LevelsImageBatchModel()
              .findOne({ level: opts.level })
              .sort({ updatedAt: -1 })
              .lean()
          )?.status as LevelsBatchStatus | undefined)
        : undefined);

    if (status === 'paused') {
      return { processed: 0, done: false };
    }
    if (status === 'done') {
      return { processed: 0, done: true };
    }

    if (mongoConfigured() && !opts.batchState) {
      await renewBatchDrainLock(opts.level, nowFn());
    }

    const rolling = opts.rollingDrain ?? drainLevelsImageJobsRolling;
    const step = await rolling({
      scope: opts.level,
      concurrency,
      claimDeadlineMs,
      timeoutMs,
      processJob: opts.processJob,
      now: nowFn,
    });
    processed += step.processed;

    if (opts.batchState) {
      if (opts.batchState.jobs_left <= 0 && !step.deadline_hit) {
        return { processed, done: true };
      }
      if (opts.batchState.status === 'running' && opts.batchState.jobs_left > 0) {
        shouldContinue = true;
      }
    } else if (mongoConfigured()) {
      const counters = await refreshBatchCounters(opts.level);
      const left = counters.left;
      if (left === 0) {
        const batchDoc = await V2LevelsImageBatchModel()
          .findOne({ level: opts.level, status: 'running' })
          .select({ total: 1 })
          .lean();
        const total = Number(batchDoc?.total ?? 0);
        // Incomplete with no open jobs — chain continue (re-enqueue/orphan heal).
        if (total > 0 && counters.done + counters.failed < total) {
          shouldContinue = true;
        } else {
          await V2LevelsImageBatchModel().updateOne(
            { level: opts.level, status: 'running' },
            {
              $set: {
                status: 'done',
                finished_at: new Date(),
                done: counters.done,
                failed: counters.failed,
                cost_usd: counters.cost_usd,
                pending_enqueue: false,
              },
              $unset: { draining_until: 1 },
            },
          );
          return { processed, done: true };
        }
      }

      const latest = await V2LevelsImageBatchModel()
        .findOne({ level: opts.level })
        .sort({ updatedAt: -1 })
        .lean();
      if (latest?.status === 'paused') {
        return { processed, done: false };
      }
      if (latest?.status === 'running' && left > 0) {
        shouldContinue = true;
      }
    } else if (!step.done) {
      shouldContinue = true;
    } else {
      return { processed, done: true };
    }
  } finally {
    if (mongoConfigured() && !opts.skipLock && !opts.batchState) {
      if (!shouldContinue) {
        // Dead-end: release (do not renew — that extended stuck windows).
        await releaseBatchDrainLock(opts.level);
      }
    }
  }

  if (shouldContinue) {
    const req = opts.requestContinue ?? requestLevelsImagesContinue;
    await req({ level: opts.level });
    return { processed, done: false, continued: true };
  }

  return { processed, done: false };
}

/** Keep picker scopes working; batch scopes are A1|A2|B1|work. */
export function asLevelsImageScope(level: LevelsBatchLevel): LevelsImageScope {
  return level;
}

export type LevelImageFailureRow = {
  key: string;
  status: string | null;
  reason: string | null;
  error_message: string | null;
  url: string | null;
  prompt: string | null;
  qa_note: unknown;
  attempt_count: number;
};

/**
 * Union failed keys from the latest batch, v2_images status=failed, and
 * v2_image_failures — for the admin «نزّل الفاشلة» download.
 */
export async function collectLevelImageFailures(
  level: LevelsBatchLevel | 'all',
): Promise<{
  level: LevelsBatchLevel | 'all';
  count: number;
  failures: LevelImageFailureRow[];
}> {
  if (!mongoConfigured()) {
    return { level, count: 0, failures: [] };
  }
  await connectMongo();

  const levels: LevelsBatchLevel[] =
    level === 'all' ? ['A1', 'A2', 'B1'] : [level];

  const keySet = new Set<string>();
  const levelKeySet = new Set<string>();

  for (const lv of levels) {
    const batch = await V2LevelsImageBatchModel()
      .findOne({ level: lv })
      .sort({ updatedAt: -1 })
      .select({ failed_keys: 1, keys: 1 })
      .lean();
    for (const k of Array.isArray(batch?.failed_keys) ? batch!.failed_keys : []) {
      if (k) keySet.add(String(k));
    }
    let scopeKeys = Array.isArray(batch?.keys)
      ? (batch!.keys as string[]).map(String)
      : [];
    if (!scopeKeys.length) {
      const planned = await planLevelsSceneImages(lv);
      scopeKeys = planned?.plan.keys ?? [];
    }
    for (const k of scopeKeys) levelKeySet.add(k);
    if (scopeKeys.length) {
      const failedImgs = await V2ImageModel()
        .find({ key: { $in: scopeKeys }, status: 'failed' })
        .select({ key: 1 })
        .lean();
      for (const d of failedImgs) keySet.add(String(d.key));
    }
  }

  const failureDocs = await V2ImageFailureModel()
    .find({ key: { $regex: /^scene\./ } })
    .select({ key: 1 })
    .lean();
  for (const d of failureDocs) {
    const k = String(d.key ?? '');
    if (!k) continue;
    if (level === 'all' || levelKeySet.has(k)) keySet.add(k);
  }

  const keys = [...keySet].sort();
  if (!keys.length) {
    return { level, count: 0, failures: [] };
  }

  const imgs = await V2ImageModel()
    .find({ key: { $in: keys } })
    .select({ key: 1, status: 1, url: 1, prompt: 1, qa_note: 1, reason: 1 })
    .lean();
  const imgByKey = new Map(imgs.map((d) => [String(d.key), d]));

  const failRows = await V2ImageFailureModel()
    .find({ key: { $in: keys } })
    .lean();
  const failByKey = new Map(failRows.map((d) => [String(d.key), d]));

  const failures: LevelImageFailureRow[] = keys.map((key) => {
    const img = imgByKey.get(key);
    const fail = failByKey.get(key);
    return {
      key,
      status: img?.status != null ? String(img.status) : null,
      reason:
        fail?.reason != null
          ? String(fail.reason)
          : img?.reason != null
            ? String(img.reason)
            : null,
      error_message:
        fail?.error_message != null ? String(fail.error_message) : null,
      url: img?.url
        ? String(img.url)
        : fail?.url
          ? String(fail.url)
          : null,
      prompt: img?.prompt
        ? String(img.prompt)
        : fail?.prompt
          ? String(fail.prompt)
          : null,
      qa_note: fail?.qa_note ?? img?.qa_note ?? null,
      attempt_count: Number(fail?.attempt_count ?? 0),
    };
  });

  return { level, count: failures.length, failures };
}

/** Open levels_scenes jobs for a scope (queued + running). Ignores drain_lock sentinels. */
export async function countLevelsScopeJobsLeft(scope: string): Promise<number> {
  if (!mongoConfigured()) return 0;
  await connectMongo();
  return V2JobModel().countDocuments({
    kind: 'image',
    status: { $in: ['queued', 'running'] },
    'input.source': LEVELS_SCENE_JOB_SOURCE,
    'input.scope': scope,
    'input.drain_lock': { $ne: true },
  });
}

/**
 * Drain deck/topic/picker scopes until idle. No level-batch document required.
 * Rolling pool + self-continue (22 §9).
 */
export async function drainLevelsScopeUntilIdle(opts: {
  scope: string;
  deadlineMs?: number;
  processJob?: (job: {
    id: string;
    key: string;
    input: Record<string, unknown>;
  }) => Promise<'ready' | 'failed' | 'skipped'>;
  now?: () => number;
  requestContinue?: typeof requestLevelsImagesContinue;
  skipLock?: boolean;
}): Promise<DrainUntilIdleResult> {
  if (!mongoConfigured() && !opts.processJob) {
    return { processed: 0, done: true };
  }
  if (mongoConfigured()) await connectMongo();

  const nowFn = opts.now ?? Date.now;
  if (!opts.skipLock && mongoConfigured()) {
    const got = await tryAcquireScopeDrainLock(opts.scope, nowFn());
    if (!got) {
      return { processed: 0, done: false, locked: true };
    }
  }

  const concurrency = levelImagesConcurrency();
  const timeoutMs = levelImagesTimeoutMs();
  const windowMs = opts.deadlineMs ?? levelImagesDrainDeadlineMs();
  const claimDeadlineMs = nowFn() + windowMs;
  let processed = 0;
  let shouldContinue = false;

  try {
    if (mongoConfigured()) await renewScopeDrainLock(opts.scope, nowFn());

    const step = await drainLevelsImageJobsRolling({
      scope: opts.scope,
      concurrency,
      claimDeadlineMs,
      timeoutMs,
      processJob: opts.processJob,
      now: nowFn,
    });
    processed += step.processed;

    const left = mongoConfigured()
      ? await countLevelsScopeJobsLeft(opts.scope)
      : step.left;

    if (left === 0) {
      if (mongoConfigured()) await releaseScopeDrainLock(opts.scope);
      return { processed, done: true };
    }
    shouldContinue = true;
  } finally {
    /* lock lease left for stale detection */
  }

  if (shouldContinue) {
    const req = opts.requestContinue ?? requestLevelsImagesContinue;
    await req({ scope: opts.scope });
    return { processed, done: false, continued: true };
  }

  return { processed, done: false };
}

export const DECK_LEVEL_BATCH_BUSY_EG =
  'فيه توليد شغال لكل المستوى ده — استنى يخلّص أو وقّفه من مكتبة الصور';

/**
 * Plan missing scene images for one deck (or topic) and return estimates.
 * Does not enqueue — caller runs enqueue + `drainLevelsScopeUntilIdle` in `after()`.
 * Refuses if that deck's A1/A2/B1 level batch is running/paused.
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
  pending_enqueue: boolean;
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
      pending_enqueue: false,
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
      pending_enqueue: false,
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
        pending_enqueue: false,
      };
    }
  }

  const n_missing = planned.plan.n_missing;
  return {
    ok: true,
    scope: planned.loaded.scope,
    level,
    enqueued: 0,
    reused: planned.plan.reused,
    n_missing,
    estimate_usd: estimateLevelImageCostUsd(n_missing),
    estimate_minutes: estimateLevelImageMinutes(n_missing),
    keys: planned.plan.keys,
    pending_enqueue: n_missing > 0,
    message_eg:
      n_missing === 0
        ? 'مفيش صور ناقصة'
        : `ولّد صور المجموعة (${n_missing})`,
  };
}
