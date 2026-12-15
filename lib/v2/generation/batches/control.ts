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
 * Cancel queued jobs; keep finished work. Running jobs finish.
 */
export async function cancelBatch(batchId: string): Promise<{
  cancelled_jobs: number;
}> {
  if (!mongoConfigured()) return { cancelled_jobs: 0 };
  await connectMongo();
  const res = await V2JobModel().updateMany(
    {
      batch_id: batchId,
      status: { $in: ['queued', 'blocked', 'paused'] },
    },
    {
      $set: { status: 'cancelled', finished_at: new Date() },
      $unset: { worker_id: 1, lease_expires_at: 1, blocked_by: 1 },
    },
  );
  await V2BatchModel().updateOne(
    { id: batchId },
    { $set: { status: 'cancelled' } },
  );
  return { cancelled_jobs: res.modifiedCount ?? 0 };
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
