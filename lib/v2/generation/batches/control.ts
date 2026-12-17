/**
 * Pause / resume / cancel / retry-failed for v2_batches (24 §3).
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2BatchModel, V2JobModel } from '@/lib/v2/mongo/models';
import { requeueFailedAndUnblock } from './deps';

export async function pauseBatch(batchId: string): Promise<boolean> {
  if (!mongoConfigured()) return false;
  await connectMongo();
  const res = await V2BatchModel().updateOne(
    { id: batchId, status: 'running' },
    { $set: { status: 'paused' } },
  );
  return (res.modifiedCount ?? 0) > 0;
}

export async function resumeBatch(batchId: string): Promise<boolean> {
  if (!mongoConfigured()) return false;
  await connectMongo();
  const res = await V2BatchModel().updateOne(
    { id: batchId, status: 'paused' },
    { $set: { status: 'running' }, $unset: { capped: 1, cap_message: 1 } },
  );
  return (res.modifiedCount ?? 0) > 0;
}

/**
 * Cancel a batch: delete all its jobs, mark batch cancelled.
 */
export async function cancelBatch(batchId: string): Promise<{
  cancelled_jobs: number;
  deleted_jobs: number;
}> {
  if (!mongoConfigured()) return { cancelled_jobs: 0, deleted_jobs: 0 };
  await connectMongo();
  const res = await V2JobModel().deleteMany({ batch_id: batchId });
  const deleted_jobs = res.deletedCount ?? 0;
  await V2BatchModel().updateOne(
    { id: batchId },
    { $set: { status: 'cancelled' } },
  );
  return { cancelled_jobs: deleted_jobs, deleted_jobs };
}

/** Requeue every failed job in the batch (and unblock dependents). */
export async function retryFailedInBatch(batchId: string): Promise<{
  requeued: string[];
}> {
  if (!mongoConfigured()) return { requeued: [] };
  await connectMongo();
  const failed = await V2JobModel()
    .find({ batch_id: batchId, status: 'failed' })
    .select({ _id: 1 })
    .lean();
  const requeued: string[] = [];
  for (const f of failed) {
    const r = await requeueFailedAndUnblock(String(f._id));
    requeued.push(...r.requeued);
  }
  await V2BatchModel().updateOne(
    { id: batchId, status: { $in: ['paused', 'cancelled', 'done'] } },
    { $set: { status: 'running' } },
  );
  return { requeued: [...new Set(requeued)] };
}

/**
 * Requeue failed/blocked jobs for one day (and unblock hard dependents).
 */
export async function retryFailedForDay(opts: {
  day: number;
  targetLang?: string;
  batchId?: string | null;
}): Promise<{
  ok: boolean;
  requeued: string[];
  batch_id: string | null;
  version: number | null;
}> {
  if (!mongoConfigured()) {
    return { ok: false, requeued: [], batch_id: null, version: null };
  }
  await connectMongo();
  const target_lang = opts.targetLang ?? 'pt-PT';
  const day = opts.day;

  let batchId = opts.batchId ?? null;
  const open = await V2JobModel()
    .find({
      day,
      target_lang,
      status: { $in: ['failed', 'blocked', 'queued', 'running', 'paused'] },
    })
    .sort({ createdAt: -1 })
    .select({ batch_id: 1, version: 1 })
    .lean();

  const versions = [
    ...new Set(
      open
        .map((j) => j.version as number | undefined)
        .filter((v): v is number => typeof v === 'number'),
    ),
  ].sort((a, b) => b - a);
  const latestVersion = versions[0] ?? null;

  if (!batchId) {
    const withBatch = open.find((j) => j.batch_id);
    batchId = (withBatch?.batch_id as string | undefined) ?? null;
  }

  const filter: Record<string, unknown> = {
    day,
    target_lang,
    status: { $in: ['failed', 'blocked'] },
  };
  if (latestVersion != null) filter.version = latestVersion;
  if (batchId) filter.batch_id = batchId;

  const failed = await V2JobModel().find(filter).select({ _id: 1 }).lean();
  const requeued: string[] = [];
  for (const f of failed) {
    const r = await requeueFailedAndUnblock(String(f._id));
    requeued.push(...r.requeued);
  }

  if (batchId) {
    await V2BatchModel().updateOne(
      { id: batchId, status: { $in: ['paused', 'cancelled', 'done'] } },
      { $set: { status: 'running' } },
    );
  }

  const unique = [...new Set(requeued)];
  return {
    ok: unique.length > 0,
    requeued: unique,
    batch_id: batchId,
    version: latestVersion,
  };
}

/**
 * Pause one day's generation: queued/blocked → paused.
 * In-flight running jobs finish. Does not flip v2_batches status.
 */
export async function pauseDayGeneration(opts: {
  day: number;
  targetLang?: string;
  batchId?: string | null;
}): Promise<{
  ok: boolean;
  paused_jobs: number;
  batch_id: string | null;
}> {
  if (!mongoConfigured()) {
    return { ok: false, paused_jobs: 0, batch_id: null };
  }
  await connectMongo();
  const target_lang = opts.targetLang ?? 'pt-PT';
  const day = opts.day;

  let batchId = opts.batchId ?? null;
  if (!batchId) {
    const open = await V2JobModel()
      .findOne({
        day,
        target_lang,
        status: { $in: ['queued', 'running', 'blocked', 'paused'] },
        batch_id: { $exists: true, $ne: null },
      })
      .sort({ createdAt: -1 })
      .select({ batch_id: 1 })
      .lean();
    batchId = (open?.batch_id as string | undefined) ?? null;
  }

  const filter: Record<string, unknown> = {
    day,
    target_lang,
    status: { $in: ['queued', 'blocked'] },
  };
  if (batchId) filter.batch_id = batchId;

  const res = await V2JobModel().updateMany(filter, {
    $set: { status: 'paused', error: 'paused by admin' },
    $unset: { worker_id: 1, lease_expires_at: 1 },
  });
  const paused_jobs = res.modifiedCount ?? 0;
  return { ok: paused_jobs > 0, paused_jobs, batch_id: batchId };
}

/**
 * Resume one day's paused jobs → queued. Does not flip v2_batches status.
 */
export async function resumeDayGeneration(opts: {
  day: number;
  targetLang?: string;
  batchId?: string | null;
}): Promise<{
  ok: boolean;
  resumed_jobs: number;
  batch_id: string | null;
  version: number | null;
}> {
  if (!mongoConfigured()) {
    return { ok: false, resumed_jobs: 0, batch_id: null, version: null };
  }
  await connectMongo();
  const target_lang = opts.targetLang ?? 'pt-PT';
  const day = opts.day;

  let batchId = opts.batchId ?? null;
  if (!batchId) {
    const paused = await V2JobModel()
      .findOne({
        day,
        target_lang,
        status: 'paused',
      })
      .sort({ createdAt: -1 })
      .select({ batch_id: 1, version: 1 })
      .lean();
    batchId = (paused?.batch_id as string | undefined) ?? null;
  }

  const filter: Record<string, unknown> = {
    day,
    target_lang,
    status: 'paused',
  };
  if (batchId) filter.batch_id = batchId;

  const sample = await V2JobModel()
    .findOne(filter)
    .select({ version: 1 })
    .lean();

  const res = await V2JobModel().updateMany(filter, {
    $set: { status: 'queued' },
    $unset: { error: 1, worker_id: 1, lease_expires_at: 1 },
  });
  const resumed_jobs = res.modifiedCount ?? 0;
  return {
    ok: resumed_jobs > 0,
    resumed_jobs,
    batch_id: batchId,
    version: (sample?.version as number | undefined) ?? null,
  };
}

/** Mark a soft job skipped so dependents can proceed. */
export async function skipSoftJob(jobId: string): Promise<boolean> {
  if (!mongoConfigured()) return false;
  await connectMongo();
  const { SOFT_SKIPPABLE_KINDS } = await import('./deps');
  const job = await V2JobModel().findById(jobId);
  if (!job) return false;
  if (!SOFT_SKIPPABLE_KINDS.has(job.kind as string)) return false;
  if (!['failed', 'blocked', 'queued', 'running'].includes(job.status)) {
    return false;
  }
  await V2JobModel().updateOne(
    { _id: jobId },
    {
      $set: {
        status: 'skipped',
        finished_at: new Date(),
        error: 'كمّل من غيرها',
        output: { skipped: true, reason: 'admin_skip' },
      },
      $unset: {
        worker_id: 1,
        lease_expires_at: 1,
        blocked_by: 1,
        failure: 1,
      },
    },
  );
  return true;
}
