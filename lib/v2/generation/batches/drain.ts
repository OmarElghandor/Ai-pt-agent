/**
 * Dual-pool rolling drain for bulk batches (24 §5–§6.1).
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2BatchModel, V2JobModel, type V2JobKind } from '@/lib/v2/mongo/models';
import {
  claimReadyJobs,
  IMAGE_JOB_KINDS,
} from '@/lib/v2/generation/lesson/graph';
import { processLessonJob, reclaimExpiredLeases } from '@/lib/v2/generation/jobs';
import { LESSON_TEXT_KINDS } from '@/lib/v2/generation/prepare/lessonDag';
import { checkPrepareCostCap } from '@/lib/v2/generation/prepare/costCap';
import {
  DRAIN_DEADLINE_MS,
  DRAIN_HEARTBEAT_MS,
  DRAIN_SECRET_HEADER,
  lessonGenConcurrency,
  levelImagesConcurrency,
} from './concurrency';

export type DrainPool = 'text' | 'images';

export type DrainResult = {
  pool: DrainPool;
  processed: number;
  deadline_hit: boolean;
  work_left: boolean;
  continued: boolean;
  skipped_reason?: string;
};

function publicBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw =
    env.BETTER_AUTH_URL?.trim() ||
    (env.VERCEL_URL?.trim() ? `https://${env.VERCEL_URL.trim()}` : '') ||
    env.NEXT_PUBLIC_APP_URL?.trim() ||
    '';
  return raw.replace(/\/$/, '');
}

export function drainSecretOk(
  req: Request,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const expected = env.DRAIN_SECRET?.trim();
  if (!expected) return false;
  const got = req.headers.get(DRAIN_SECRET_HEADER)?.trim();
  return Boolean(got && got === expected);
}

async function acquireHeartbeat(
  pool: DrainPool,
  batchId?: string,
): Promise<{ ok: boolean; batchIds: string[] }> {
  const until = new Date(Date.now() + DRAIN_HEARTBEAT_MS);
  const now = new Date();
  const field =
    pool === 'text' ? 'drain_heartbeat.text' : 'drain_heartbeat.images';

  const query: Record<string, unknown> = { status: 'running' };
  if (batchId) query.id = batchId;

  const batches = await V2BatchModel()
    .find(query)
    .select({ id: 1, drain_heartbeat: 1, status: 1 })
    .lean();

  const acquired: string[] = [];
  for (const b of batches) {
    const res = await V2BatchModel().updateOne(
      {
        id: b.id,
        status: 'running',
        $or: [
          { [`${field}.until`]: { $exists: false } },
          { [`${field}.until`]: null },
          { [`${field}.until`]: { $lte: now } },
        ],
      },
      { $set: { [field]: { until, at: now } } },
    );
    if ((res.modifiedCount ?? 0) > 0) acquired.push(b.id as string);
  }

  if (acquired.length) return { ok: true, batchIds: acquired };

  // Work exists without a fresh lock — soft-proceed (e.g. orphaned jobs).
  const kinds: V2JobKind[] =
    pool === 'text' ? [...LESSON_TEXT_KINDS] : [...IMAGE_JOB_KINDS];
  const anyQueued = await V2JobModel().exists({
    status: { $in: ['queued', 'running'] },
    kind: { $in: kinds },
    ...(batchId
      ? { batch_id: batchId }
      : { batch_id: { $exists: true, $ne: null } }),
  });
  if (anyQueued) {
    // Another drain may hold the heartbeat — skip to avoid double-claim.
    if (batches.length) {
      return { ok: false, batchIds: [] };
    }
    return { ok: true, batchIds: [] };
  }

  return { ok: false, batchIds: [] };
}

async function refreshHeartbeat(
  batchIds: string[],
  pool: DrainPool,
): Promise<void> {
  if (!batchIds.length) return;
  const until = new Date(Date.now() + DRAIN_HEARTBEAT_MS);
  const field =
    pool === 'text' ? 'drain_heartbeat.text' : 'drain_heartbeat.images';
  await V2BatchModel().updateMany(
    { id: { $in: batchIds } },
    { $set: { [field]: { until, at: new Date() } } },
  );
}

async function releaseHeartbeat(
  batchIds: string[],
  pool: DrainPool,
): Promise<void> {
  if (!batchIds.length) return;
  const field =
    pool === 'text' ? 'drain_heartbeat.text' : 'drain_heartbeat.images';
  await V2BatchModel().updateMany(
    { id: { $in: batchIds } },
    { $unset: { [`${field}.until`]: 1 } },
  );
}

async function workLeftForPool(
  pool: DrainPool,
  batchId?: string,
): Promise<boolean> {
  const kinds: V2JobKind[] =
    pool === 'text' ? [...LESSON_TEXT_KINDS] : [...IMAGE_JOB_KINDS];
  const n = await V2JobModel().countDocuments({
    status: { $in: ['queued', 'running'] },
    kind: { $in: kinds },
    ...(batchId
      ? { batch_id: batchId }
      : { batch_id: { $exists: true, $ne: null } }),
  });
  return n > 0;
}

export async function countBatchWorkLeft(batchId?: string): Promise<number> {
  if (!mongoConfigured()) return 0;
  await connectMongo();
  const filter: Record<string, unknown> = {
    status: { $in: ['queued', 'running', 'blocked'] },
  };
  if (batchId) filter.batch_id = batchId;
  else filter.batch_id = { $exists: true, $ne: null };
  return V2JobModel().countDocuments(filter);
}

/**
 * Kick a signed self-continue request for the drain route (backup path).
 */
export async function requestBatchDrainContinue(opts?: {
  pool?: DrainPool;
  batchId?: string;
  fetchImpl?: typeof fetch;
  env?: NodeJS.ProcessEnv;
}): Promise<{ ok: boolean; skipped?: boolean; status?: number }> {
  const env = opts?.env ?? process.env;
  const secret = env.DRAIN_SECRET?.trim();
  const base = publicBaseUrl(env);
  if (!secret || !base) {
    return { ok: false, skipped: true };
  }
  const fetchFn = opts?.fetchImpl ?? fetch;
  try {
    const res = await fetchFn(`${base}/api/v2/admin/batches/drain`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        [DRAIN_SECRET_HEADER]: secret,
      },
      body: JSON.stringify({
        pool: opts?.pool ?? 'all',
        batch_id: opts?.batchId,
      }),
    });
    return { ok: res.ok, status: res.status };
  } catch (err) {
    console.error(
      '[v2-batches] continue failed',
      err instanceof Error ? err.message : err,
    );
    return { ok: false };
  }
}

/** In-process continue registry (no HTTP / no DRAIN_SECRET required). */
type ContinueScheduler = (opts: {
  pool: DrainPool | 'all';
  batchId?: string;
}) => void;

let continueScheduler: ContinueScheduler | null = null;

/**
 * Register how to schedule the next drain slice (set from the drain route via after()).
 */
export function setBatchDrainContinueScheduler(
  fn: ContinueScheduler | null,
): void {
  continueScheduler = fn;
}

export function scheduleInProcessDrainContinue(opts: {
  pool: DrainPool | 'all';
  batchId?: string;
}): boolean {
  if (!continueScheduler) return false;
  try {
    continueScheduler(opts);
    return true;
  } catch (err) {
    console.error(
      '[v2-batches] in-process continue failed',
      err instanceof Error ? err.message : err,
    );
    return false;
  }
}

export type DrainPoolOpts = {
  pool: DrainPool;
  deadlineMs?: number;
  concurrency?: number;
  /** Injectable processor for tests. */
  processJob?: (job: {
    id: string;
    kind: string;
    day: number;
  }) => Promise<void>;
  /** Injectable continue kick (HTTP). */
  requestContinue?: typeof requestBatchDrainContinue;
  /** Prefer in-process continue when available (default true). */
  preferInProcessContinue?: boolean;
  workerId?: string;
  /** Skip heartbeat acquire (unit tests with no batches). */
  skipHeartbeat?: boolean;
  batchId?: string;
};

/**
 * Rolling drain one pool until deadline or idle.
 */
export async function drainBatchPool(
  opts: DrainPoolOpts,
): Promise<DrainResult> {
  if (!mongoConfigured()) {
    return {
      pool: opts.pool,
      processed: 0,
      deadline_hit: false,
      work_left: false,
      continued: false,
      skipped_reason: 'no_mongo',
    };
  }
  await connectMongo();

  const deadlineMs = opts.deadlineMs ?? DRAIN_DEADLINE_MS;
  const deadlineAt = Date.now() + deadlineMs;
  const concurrency =
    opts.concurrency ??
    (opts.pool === 'text'
      ? lessonGenConcurrency()
      : levelImagesConcurrency());
  const workerId =
    opts.workerId ?? `batch-drain-${opts.pool}-${Date.now().toString(36)}`;
  const processJob =
    opts.processJob ??
    (async (job) => {
      const { getJob } = await import('@/lib/v2/generation/jobs');
      const full = await getJob(job.id);
      if (!full) return;
      await processLessonJob(full, workerId);
    });

  let batchIds: string[] = [];
  if (!opts.skipHeartbeat) {
    const lock = await acquireHeartbeat(opts.pool, opts.batchId);
    if (!lock.ok) {
      return {
        pool: opts.pool,
        processed: 0,
        deadline_hit: false,
        work_left: await workLeftForPool(opts.pool, opts.batchId),
        continued: false,
        skipped_reason: 'heartbeat_held',
      };
    }
    batchIds = lock.batchIds;
  }

  await reclaimExpiredLeases();

  let processed = 0;
  let deadline_hit = false;
  const inFlight = new Set<Promise<void>>();

  const kinds: V2JobKind[] =
    opts.pool === 'text' ? [...LESSON_TEXT_KINDS] : [...IMAGE_JOB_KINDS];

  try {
    while (true) {
      if (Date.now() >= deadlineAt) {
        deadline_hit = true;
        break;
      }

      const runningCount = await V2BatchModel().countDocuments({
        status: 'running',
        ...(opts.batchId ? { id: opts.batchId } : {}),
      });
      if (runningCount === 0) break;

      const cap = await checkPrepareCostCap();
      if (!cap.ok) {
        await V2BatchModel().updateMany(
          { status: 'running' },
          {
            $set: {
              capped: true,
              cap_message: cap.reason ?? 'وقف عند الحد',
            },
          },
        );
        break;
      }

      while (inFlight.size < concurrency) {
        if (Date.now() >= deadlineAt) {
          deadline_hit = true;
          break;
        }
        const claimed = await claimReadyJobs(workerId, 1, {
          kinds,
          batchId: opts.batchId,
          hasBatchId: !opts.batchId,
        });
        if (!claimed.length) break;
        const job = claimed[0]!;
        const p = (async () => {
          try {
            await processJob(job);
            processed += 1;
          } catch (err) {
            console.error(
              `[v2-batches] job ${job.id} error`,
              err instanceof Error ? err.message : err,
            );
          }
        })();
        inFlight.add(p);
        void p.finally(() => inFlight.delete(p));
      }

      if (deadline_hit) break;

      if (inFlight.size === 0) {
        const scope = opts.batchId
          ? { batch_id: opts.batchId }
          : { batch_id: { $exists: true, $ne: null } };
        const queued = await V2JobModel().countDocuments({
          status: 'queued',
          kind: { $in: kinds },
          ...scope,
        });
        const running = await V2JobModel().countDocuments({
          status: 'running',
          kind: { $in: kinds },
          ...scope,
        });
        if (queued === 0 && running === 0) break;
        await new Promise((r) => setTimeout(r, 500));
        if (Date.now() >= deadlineAt) {
          deadline_hit = true;
          break;
        }
        continue;
      }

      await refreshHeartbeat(batchIds, opts.pool);
      await Promise.race([
        ...inFlight,
        new Promise((r) => setTimeout(r, 2000)),
      ]);
    }

    if (inFlight.size) {
      await Promise.allSettled([...inFlight]);
    }
  } finally {
    await releaseHeartbeat(batchIds, opts.pool);
  }

  await maybeMarkBatchesDone(opts.batchId);

  const work_left = await workLeftForPool(opts.pool, opts.batchId);
  let continued = false;
  if (work_left) {
    const preferInProcess = opts.preferInProcessContinue !== false;
    let inProcess = false;
    if (preferInProcess) {
      inProcess = scheduleInProcessDrainContinue({
        pool: opts.pool,
        batchId: opts.batchId,
      });
    }
    // Always try HTTP continue when configured: nested after() shares the same
    // maxDuration budget; a new invocation is required for the next 240s slice.
    const kick = opts.requestContinue ?? requestBatchDrainContinue;
    const res = await kick({
      pool: opts.pool,
      batchId: opts.batchId,
    });
    const httpOk = Boolean(res.ok);
    continued = inProcess || httpOk;
    if (!continued && res.skipped) {
      console.warn(
        '[v2-batches] work_left but continue skipped (set DRAIN_SECRET + BETTER_AUTH_URL)',
      );
    }
  }

  return {
    pool: opts.pool,
    processed,
    deadline_hit,
    work_left,
    continued,
  };
}

/**
 * Mark batch done only when every selected day has no open work AND
 * at least one job was tagged for the batch (avoid false-done on empty enqueue).
 */
async function maybeMarkBatchesDone(batchId?: string): Promise<void> {
  const query: Record<string, unknown> = { status: 'running' };
  if (batchId) query.id = batchId;
  const running = await V2BatchModel().find(query).select({ id: 1, days: 1 });

  for (const b of running) {
    const id = b.id as string;
    const tagged = await V2JobModel().countDocuments({ batch_id: id });
    if (tagged === 0) {
      // Still running with no jobs — leave as running so UI can show lint skips
      // or wait for enqueue; only auto-done if all days were lint-skipped.
      const batch = await V2BatchModel()
        .findOne({ id })
        .select({ days: 1, lint_skipped: 1 })
        .lean();
      const days = (batch?.days as number[]) ?? [];
      const skipped = new Set(
        ((batch?.lint_skipped as Array<{ day: number }>) ?? []).map(
          (l) => l.day,
        ),
      );
      if (days.length && days.every((d) => skipped.has(d))) {
        await V2BatchModel().updateOne({ id }, { $set: { status: 'done' } });
      }
      continue;
    }

    const left = await V2JobModel().countDocuments({
      batch_id: id,
      status: { $in: ['queued', 'running', 'blocked'] },
    });
    if (left === 0) {
      const cost = await V2JobModel().aggregate([
        { $match: { batch_id: id } },
        { $group: { _id: null, sum: { $sum: '$usd_estimate' } } },
      ]);
      await V2BatchModel().updateOne(
        { id },
        {
          $set: {
            status: 'done',
            cost_usd: cost[0]?.sum ?? 0,
          },
        },
      );
    }
  }
}

/**
 * Drain both pools (or one). Used by the drain route and admin kick.
 */
export async function drainBatches(opts?: {
  pool?: DrainPool | 'all';
  deadlineMs?: number;
  processJob?: DrainPoolOpts['processJob'];
  requestContinue?: typeof requestBatchDrainContinue;
  preferInProcessContinue?: boolean;
  skipHeartbeat?: boolean;
  batchId?: string;
}): Promise<DrainResult[]> {
  const pool = opts?.pool ?? 'all';
  const results: DrainResult[] = [];
  if (pool === 'all' || pool === 'text') {
    results.push(
      await drainBatchPool({
        pool: 'text',
        deadlineMs: opts?.deadlineMs,
        processJob: opts?.processJob,
        requestContinue: opts?.requestContinue,
        preferInProcessContinue: opts?.preferInProcessContinue,
        skipHeartbeat: opts?.skipHeartbeat,
        batchId: opts?.batchId,
      }),
    );
  }
  if (pool === 'all' || pool === 'images') {
    results.push(
      await drainBatchPool({
        pool: 'images',
        deadlineMs: opts?.deadlineMs,
        processJob: opts?.processJob,
        requestContinue: opts?.requestContinue,
        preferInProcessContinue: opts?.preferInProcessContinue,
        skipHeartbeat: opts?.skipHeartbeat,
        batchId: opts?.batchId,
      }),
    );
  }
  return results;
}

export function isDrainHeartbeatAlive(
  until: Date | string | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (until == null) return false;
  const t = typeof until === 'string' ? Date.parse(until) : until.getTime();
  return Number.isFinite(t) && t > nowMs;
}
