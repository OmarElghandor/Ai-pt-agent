/**
 * Rolling-pool drain for level/deck scene images (22 §9 Q3).
 * Keeps N jobs in flight; never auto-retries failed images (429 requeue ≠ retry).
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  V2ImageFailureModel,
  V2ImageModel,
  V2JobModel,
} from '@/lib/v2/mongo/models';
import { STALE_GENERATING_MS } from './sentenceImages';

export const LEVEL_IMAGES_TIMEOUT_MS_DEFAULT = 60_000;
export const LEVEL_IMAGES_DRAIN_LOCK_MS = 90_000;
export const LEVEL_IMAGES_429_BACKOFF_MS = 30_000;

export class ImageTimeoutError extends Error {
  readonly isTimeout = true as const;
  constructor(label: string, ms: number) {
    super(`${label} timeout after ${ms}ms`);
    this.name = 'ImageTimeoutError';
  }
}

export function isImageTimeoutError(err: unknown): boolean {
  return (
    err instanceof ImageTimeoutError ||
    (err instanceof Error &&
      (err as { isTimeout?: boolean }).isTimeout === true)
  );
}

export function isRateLimitError(err: unknown): boolean {
  if (err == null) return false;
  if (typeof err === 'object') {
    const o = err as { status?: number; statusCode?: number; code?: number };
    if (o.status === 429 || o.statusCode === 429 || o.code === 429) return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return (
    /\b429\b/.test(msg) ||
    /rate.?limit/i.test(msg) ||
    /too many requests/i.test(msg)
  );
}

export async function withImageTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new ImageTimeoutError(label, ms)),
      ms,
    );
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export type LevelsRollingOutcome =
  | 'ready'
  | 'failed'
  | 'skipped'
  | 'rate_limited'
  | 'missed';

export type LevelsRollingDrainResult = {
  processed: number;
  ready: number;
  failed: number;
  rate_limited: number;
  left: number;
  done: boolean;
  keys: string[];
  /** Concurrency after 429 reductions (never below 2). */
  concurrency: number;
  /** True when claim deadline hit while jobs may remain. */
  deadline_hit: boolean;
};

export type LevelsRollingJobRef = { id: string; key: string };

/**
 * Pure helper: after a 429, drop N by 2 (floor 2).
 */
export function reduceConcurrencyAfter429(n: number): number {
  return Math.max(2, Math.floor(n) - 2);
}

/**
 * Upsert a provider_error row. Never used for 429.
 */
export async function recordLevelImageProviderFailure(opts: {
  key: string;
  error_message: string;
  model?: string | null;
  prompt?: string | null;
}): Promise<void> {
  if (!mongoConfigured() || !opts.key) return;
  await connectMongo();
  const existing = await V2ImageFailureModel().findOne({ key: opts.key }).lean();
  const attempt_count = Number(existing?.attempt_count ?? 0) + 1;
  await V2ImageFailureModel().findOneAndUpdate(
    { key: opts.key },
    {
      $set: {
        key: opts.key,
        reason: 'provider_error',
        error_message: opts.error_message.slice(0, 500),
        model: opts.model ?? null,
        prompt: opts.prompt ?? null,
        attempt_count,
      },
    },
    { upsert: true },
  );
}

async function markJobFailedProvider(opts: {
  jobId: string;
  key: string;
  message: string;
}): Promise<void> {
  await V2JobModel().updateOne(
    { _id: opts.jobId, status: { $in: ['running', 'queued'] } },
    {
      $set: {
        status: 'failed',
        finished_at: new Date(),
        error: opts.message.slice(0, 400),
        output: { key: opts.key, status: 'failed', reason: 'provider_error' },
      },
      $unset: { worker_id: 1, lease_expires_at: 1, not_before: 1 },
    },
  );
  await V2ImageModel().updateOne(
    { key: opts.key },
    {
      $set: {
        status: 'failed',
        reason: opts.message.slice(0, 400),
      },
      $unset: { generating_started_at: 1 },
    },
  );
  await recordLevelImageProviderFailure({
    key: opts.key,
    error_message: opts.message,
  });
}

async function requeueRateLimited(opts: {
  jobId: string;
  backoffMs: number;
  nowMs: number;
}): Promise<void> {
  await V2JobModel().updateOne(
    { _id: opts.jobId, status: { $in: ['running', 'queued'] } },
    {
      $set: {
        status: 'queued',
        not_before: new Date(opts.nowMs + opts.backoffMs),
        error: 'rate_limited_429',
      },
      $unset: { worker_id: 1, lease_expires_at: 1 },
    },
  );
}

/**
 * Rolling pool: keep up to `concurrency` jobs in flight until idle or claim deadline.
 * Work-deck batch-wait drain is unchanged — this is levels_scenes only.
 */
export async function drainLevelsImageJobsRolling(opts: {
  scope: string;
  concurrency: number;
  /** Stop claiming new jobs after this absolute timestamp (ms). */
  claimDeadlineMs: number;
  timeoutMs?: number;
  processJob?: (job: {
    id: string;
    key: string;
    input: Record<string, unknown>;
  }) => Promise<'ready' | 'failed' | 'skipped'>;
  now?: () => number;
  /** Test hook: supply the next queued refs instead of Mongo. */
  claimNext?: () => Promise<LevelsRollingJobRef | null>;
  /** Test hook after a job finishes (before claiming next). */
  onSettled?: (outcome: LevelsRollingOutcome, key: string) => void;
}): Promise<LevelsRollingDrainResult> {
  const nowFn = opts.now ?? Date.now;
  let concurrency = Math.max(2, Math.floor(opts.concurrency));
  const timeoutMs = opts.timeoutMs ?? LEVEL_IMAGES_TIMEOUT_MS_DEFAULT;
  const jobFilter = {
    kind: 'image' as const,
    'input.source': 'levels_scenes',
    'input.scope': opts.scope,
  };

  if (!opts.claimNext && !mongoConfigured()) {
    return {
      processed: 0,
      ready: 0,
      failed: 0,
      rate_limited: 0,
      left: 0,
      done: true,
      keys: [],
      concurrency,
      deadline_hit: false,
    };
  }

  if (!opts.claimNext) {
    await connectMongo();
    await V2JobModel().updateMany(
      {
        ...jobFilter,
        status: 'running',
        lease_expires_at: { $lt: new Date(nowFn()) },
      },
      {
        $set: { status: 'queued' },
        $unset: { worker_id: 1, lease_expires_at: 1 },
      },
    );
    const staleBefore = new Date(nowFn() - STALE_GENERATING_MS);
    await V2ImageModel().updateMany(
      {
        status: 'generating',
        generating_started_at: { $lt: staleBefore },
        used_by: `levels:${opts.scope}`,
      },
      {
        $set: { status: 'failed', reason: 'stale generating reset' },
        $unset: { generating_started_at: 1 },
      },
    );
  }

  async function claimOneFromMongo(): Promise<LevelsRollingJobRef | null> {
    const now = nowFn();
    const doc = await V2JobModel()
      .findOneAndUpdate(
        {
          ...jobFilter,
          status: 'queued',
          'input.drain_lock': { $ne: true },
          $or: [
            { not_before: { $exists: false } },
            { not_before: null },
            { not_before: { $lte: new Date(now) } },
          ],
        },
        {
          $set: {
            status: 'running',
            worker_id: `levels-rolling-${process.pid}`,
            lease_expires_at: new Date(now + 10 * 60 * 1000),
          },
          $unset: { not_before: 1 },
        },
        { sort: { createdAt: 1 }, returnDocument: 'after' },
      )
      .lean();
    if (!doc) return null;
    const key = String(
      (doc.input as { key?: string } | undefined)?.key ?? '',
    );
    return { id: String(doc._id), key };
  }

  const claimNext = opts.claimNext ?? claimOneFromMongo;

  let ready = 0;
  let failed = 0;
  let rate_limited = 0;
  const keys: string[] = [];
  let deadline_hit = false;

  type Inflight = {
    key: string;
    promise: Promise<LevelsRollingOutcome>;
  };
  const inflight = new Map<string, Inflight>();

  async function runClaimed(ref: LevelsRollingJobRef): Promise<LevelsRollingOutcome> {
    if (!ref.key) {
      if (!opts.claimNext) {
        await V2JobModel().updateOne(
          { _id: ref.id },
          {
            $set: { status: 'failed', error: 'missing key', finished_at: new Date() },
            $unset: { worker_id: 1, lease_expires_at: 1 },
          },
        );
      }
      return 'missed';
    }

    // Skip ready keys without calling the image API (resume / reuse).
    // Force regen must overwrite ready images — never take this shortcut.
    if (!opts.processJob && !opts.claimNext) {
      const jobDoc = await V2JobModel()
        .findById(ref.id)
        .select({ input: 1 })
        .lean();
      const force = Boolean(
        (jobDoc?.input as { force?: boolean } | undefined)?.force,
      );
      if (!force) {
        const img = await V2ImageModel()
          .findOne({ key: ref.key })
          .select({ status: 1 })
          .lean();
        if (img?.status === 'ready') {
          await V2JobModel().updateOne(
            { _id: ref.id },
            {
              $set: {
                status: 'done',
                finished_at: new Date(),
                output: { key: ref.key, status: 'ready', reused: true },
              },
              $unset: { worker_id: 1, lease_expires_at: 1 },
            },
          );
          return 'skipped';
        }
      }
    }

    try {
      if (opts.processJob) {
        const claimed = opts.claimNext
          ? { input: {} as Record<string, unknown> }
          : await V2JobModel().findById(ref.id).select({ input: 1 }).lean();
        const input =
          (claimed && 'input' in claimed
            ? (claimed.input as Record<string, unknown>)
            : {}) ?? {};
        const outcome = await withImageTimeout(
          opts.processJob({ id: ref.id, key: ref.key, input }),
          timeoutMs,
          `levels ${ref.key}`,
        );
        if (!opts.claimNext) {
          if (outcome === 'ready') {
            await V2JobModel().updateOne(
              { _id: ref.id },
              {
                $set: {
                  status: 'done',
                  finished_at: new Date(),
                  output: { key: ref.key, status: 'ready', stub: true },
                },
                $unset: { worker_id: 1, lease_expires_at: 1 },
              },
            );
            await V2ImageModel().updateOne(
              { key: ref.key },
              { $set: { status: 'ready', url: `stub://levels/${ref.key}` } },
            );
          } else if (outcome === 'failed') {
            await markJobFailedProvider({
              jobId: ref.id,
              key: ref.key,
              message: 'stub failed',
            });
          } else {
            await V2JobModel().updateOne(
              { _id: ref.id },
              {
                $set: { status: 'done', finished_at: new Date() },
                $unset: { worker_id: 1, lease_expires_at: 1 },
              },
            );
          }
        }
        return outcome;
      }

      const { processLessonJob } = await import('@/lib/v2/generation/jobs');
      const { docToJobView } = await import('@/lib/v2/generation/lesson/graph');
      const workerId = `levels-rolling-${process.pid}-${Date.now().toString(36)}`;
      const jobDoc = await V2JobModel().findById(ref.id);
      if (!jobDoc || jobDoc.status !== 'running') return 'missed';
      await V2JobModel().updateOne(
        { _id: ref.id },
        { $set: { worker_id: workerId } },
      );
      const view = docToJobView(jobDoc);
      await withImageTimeout(
        processLessonJob(view, workerId),
        timeoutMs,
        `image ${ref.key}`,
      );
      const after = await V2JobModel()
        .findById(ref.id)
        .select({ status: 1, output: 1 })
        .lean();
      const outStatus = String(
        (after?.output as { status?: string } | undefined)?.status ??
          after?.status ??
          '',
      );
      if (outStatus === 'ready' || after?.status === 'done') return 'ready';
      if (after?.status === 'failed' || outStatus === 'failed') return 'failed';
      return 'skipped';
    } catch (err) {
      if (isRateLimitError(err)) {
        if (!opts.claimNext) {
          await requeueRateLimited({
            jobId: ref.id,
            backoffMs: LEVEL_IMAGES_429_BACKOFF_MS,
            nowMs: nowFn(),
          });
        }
        return 'rate_limited';
      }
      const message = err instanceof Error ? err.message : String(err);
      if (!opts.claimNext) {
        await markJobFailedProvider({
          jobId: ref.id,
          key: ref.key,
          message: isImageTimeoutError(err)
            ? `provider_error: timeout — ${message}`
            : `provider_error: ${message}`,
        });
      }
      return 'failed';
    }
  }

  function track(ref: LevelsRollingJobRef): void {
    const slotId = ref.id;
    const promise = runClaimed(ref).then((outcome) => {
      inflight.delete(slotId);
      if (ref.key) keys.push(ref.key);
      if (outcome === 'ready' || outcome === 'skipped') ready += 1;
      else if (outcome === 'failed') failed += 1;
      else if (outcome === 'rate_limited') {
        rate_limited += 1;
        concurrency = reduceConcurrencyAfter429(concurrency);
      }
      opts.onSettled?.(outcome, ref.key);
      return outcome;
    });
    inflight.set(slotId, { key: ref.key, promise });
  }

  while (true) {
    const now = nowFn();
    const canClaim = now < opts.claimDeadlineMs;

    if (!canClaim) {
      deadline_hit = true;
      break;
    }

    while (inflight.size < concurrency && nowFn() < opts.claimDeadlineMs) {
      const ref = await claimNext();
      if (!ref) break;
      track(ref);
    }

    if (inflight.size === 0) break;

    await Promise.race([...inflight.values()].map((i) => i.promise));
  }

  // Wait for in-flight after claim deadline (or idle fill).
  if (inflight.size > 0) {
    await Promise.all([...inflight.values()].map((i) => i.promise));
  }

  let left = 0;
  if (opts.claimNext) {
    // Tests without Mongo: left unknown; done when we didn't hit deadline and idle.
    left = deadline_hit ? 1 : 0;
  } else if (mongoConfigured()) {
    left = await V2JobModel().countDocuments({
      ...jobFilter,
      status: { $in: ['queued', 'running'] },
      'input.drain_lock': { $ne: true },
    });
  }

  return {
    processed: keys.length,
    ready,
    failed,
    rate_limited,
    left,
    done: left === 0 && !deadline_hit,
    keys,
    concurrency,
    deadline_hit,
  };
}
