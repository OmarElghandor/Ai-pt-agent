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
): Promise<{ ok: boolean; batchIds: string[] }> {
  const until = new Date(Date.now() + DRAIN_HEARTBEAT_MS);
  const now = new Date();
  const field = pool === 'text' ? 'drain_heartbeat.text' : 'drain_heartbeat.images';

  // Find running batches; try to acquire heartbeat on each that is free
  const batches = await V2BatchModel()
    .find({ status: 'running' })
    .select({ id: 1, drain_heartbeat: 1, status: 1 })
    .lean();

  const acquired: string[] = [];
  for (const b of batches) {
    const hb = (b as { drain_heartbeat?: Record<string, { until?: Date }> })
      .drain_heartbeat?.[pool];
    const untilExisting = hb?.until ? new Date(hb.until).getTime() : 0;
    if (untilExisting > now.getTime()) {
      continue; // another drain holds this pool
    }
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

  if (!acquired.length && batches.length) {
    // Global pool lock via first running batch even if none acquired
    // (all heartbeats fresh) → skip
    return { ok: false, batchIds: [] };
  }

  // Also allow drain when there are batch-tagged jobs but batch doc missing heartbeat
  if (!acquired.length) {
    const anyQueued = await V2JobModel().exists({
      status: { $in: ['queued', 'running'] },
      batch_id: { $exists: true, $ne: null },
      kind: {
        $in:
          pool === 'text'
            ? [...LESSON_TEXT_KINDS]
            : [...IMAGE_JOB_KINDS],
      },
    });
    if (!anyQueued) return { ok: false, batchIds: [] };
    // Soft-acquire: create ephemeral heartbeat on any running batch or proceed
    return { ok: true, batchIds: [] };
  }

  return { ok: true, batchIds: acquired };
}

async function refreshHeartbeat(batchIds: string[], pool: DrainPool): Promise<void> {
  if (!batchIds.length) return;
  const until = new Date(Date.now() + DRAIN_HEARTBEAT_MS);
  const field = pool === 'text' ? 'drain_heartbeat.text' : 'drain_heartbeat.images';
  await V2BatchModel().updateMany(
    { id: { $in: batchIds } },
    { $set: { [field]: { until, at: new Date() } } },
  );
}

async function releaseHeartbeat(batchIds: string[], pool: DrainPool): Promise<void> {
  if (!batchIds.length) return;
  const field = pool === 'text' ? 'drain_heartbeat.text' : 'drain_heartbeat.images';
  await V2BatchModel().updateMany(
    { id: { $in: batchIds } },
    { $unset: { [`${field}.until`]: 1 } },
  );
}

async function anyPausedBatchesBlocking(): Promise<boolean> {
  // Pause stops claiming — if ALL running batches are paused, stop.
  const running = await V2BatchModel().countDocuments({ status: 'running' });
  return running === 0;
}

async function workLeftForPool(pool: DrainPool): Promise<boolean> {
  const kinds: V2JobKind[] =
    pool === 'text' ? [...LESSON_TEXT_KINDS] : [...IMAGE_JOB_KINDS];
  const n = await V2JobModel().countDocuments({
    status: { $in: ['queued', 'running'] },
    kind: { $in: kinds },
    batch_id: { $exists: true, $ne: null },
  });
  return n > 0;
}

export async function countBatchWorkLeft(batchId?: string): Promise<number> {
  const filter: Record<string, unknown> = {
    status: { $in: ['queued', 'running', 'blocked'] },
  };
  if (batchId) filter.batch_id = batchId;
  else filter.batch_id = { $exists: true, $ne: null };
  return V2JobModel().countDocuments(filter);
}

/**
 * Kick a signed self-continue request for the drain route.
 */
export async function requestBatchDrainContinue(opts?: {
  pool?: DrainPool;
  fetchImpl?: typeof fetch;
  env?: NodeJS.ProcessEnv;
}): Promise<{ ok: boolean; skipped?: boolean; status?: number }> {
  const env = opts?.env ?? process.env;
  const secret = env.DRAIN_SECRET?.trim();
  const base = publicBaseUrl(env);
  if (!secret || !base) {
    console.warn(
      '[v2-batches] continue skipped: missing DRAIN_SECRET or base URL',
    );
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
      body: JSON.stringify({ pool: opts?.pool ?? 'all' }),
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

export type DrainPoolOpts = {
  pool: DrainPool;
  deadlineMs?: number;
  concurrency?: number;
  /** Injectable processor for tests. */
  processJob?: (job: { id: string; kind: string; day: number }) => Promise<void>;
  /** Injectable continue kick. */
  requestContinue?: typeof requestBatchDrainContinue;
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
    const lock = await acquireHeartbeat(opts.pool);
    if (!lock.ok) {
      return {
        pool: opts.pool,
        processed: 0,
        deadline_hit: false,
        work_left: await workLeftForPool(opts.pool),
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

      if (await anyPausedBatchesBlocking()) {
        // Still process if there are unpaused batches — check specifically
        const running = await V2BatchModel().countDocuments({
          status: 'running',
        });
        if (running === 0) break;
      }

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

      // Fill up to concurrency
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
        // Idle — check if anything still waiting on deps
        const queued = await V2JobModel().countDocuments({
          status: 'queued',
          kind: { $in: kinds },
          ...(opts.batchId ? { batch_id: opts.batchId } : { batch_id: { $exists: true, $ne: null } }),
        });
        const running = await V2JobModel().countDocuments({
          status: 'running',
          kind: { $in: kinds },
          ...(opts.batchId ? { batch_id: opts.batchId } : { batch_id: { $exists: true, $ne: null } }),
        });
        if (queued === 0 && running === 0) break;
        // Wait briefly for deps to unlock
        await new Promise((r) => setTimeout(r, 500));
        if (Date.now() >= deadlineAt) {
          deadline_hit = true;
          break;
        }
        // Try one more claim round
        continue;
      }

      await refreshHeartbeat(batchIds, opts.pool);
      await Promise.race([...inFlight, new Promise((r) => setTimeout(r, 2000))]);
    }

    // Wait for in-flight to settle (bounded)
    if (inFlight.size) {
      await Promise.allSettled([...inFlight]);
    }
  } finally {
    await releaseHeartbeat(batchIds, opts.pool);
  }

  // Mark done batches
  await maybeMarkBatchesDone();

  const work_left = await workLeftForPool(opts.pool);
  let continued = false;
  if (work_left) {
    const kick = opts.requestContinue ?? requestBatchDrainContinue;
    const res = await kick({ pool: opts.pool });
    continued = Boolean(res.ok);
  }

  return {
    pool: opts.pool,
    processed,
    deadline_hit,
    work_left,
    continued,
  };
}

async function maybeMarkBatchesDone(): Promise<void> {
  const running = await V2BatchModel().find({ status: 'running' }).select({ id: 1 });
  for (const b of running) {
    const left = await V2JobModel().countDocuments({
      batch_id: b.id,
      status: { $in: ['queued', 'running', 'blocked'] },
    });
    if (left === 0) {
      const cost = await V2JobModel().aggregate([
        { $match: { batch_id: b.id } },
        { $group: { _id: null, sum: { $sum: '$usd_estimate' } } },
      ]);
      await V2BatchModel().updateOne(
        { id: b.id },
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
