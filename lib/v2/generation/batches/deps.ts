/**
 * Hard/soft dependency edges for bulk lesson generation (24 §4.1).
 */

import mongoose from 'mongoose';
import { V2JobModel } from '@/lib/v2/mongo/models';

export type DepEdgeStrength = 'hard' | 'soft';

export type DepEdge = {
  job: mongoose.Types.ObjectId;
  edge: DepEdgeStrength;
};

export function hardDep(
  id: mongoose.Types.ObjectId | string,
): DepEdge {
  return {
    job: typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id,
    edge: 'hard',
  };
}

export function softDep(
  id: mongoose.Types.ObjectId | string,
): DepEdge {
  return {
    job: typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id,
    edge: 'soft',
  };
}

/** Normalize Mixed depends_on entries (legacy bare ObjectId = hard). */
export function normalizeDepEdges(raw: unknown[] | undefined | null): DepEdge[] {
  if (!raw?.length) return [];
  const out: DepEdge[] = [];
  for (const entry of raw) {
    if (entry == null) continue;
    if (
      typeof entry === 'object' &&
      entry !== null &&
      'job' in entry &&
      (entry as { job?: unknown }).job != null
    ) {
      const e = entry as { job: mongoose.Types.ObjectId | string; edge?: string };
      out.push({
        job:
          typeof e.job === 'string'
            ? new mongoose.Types.ObjectId(e.job)
            : e.job,
        edge: e.edge === 'soft' ? 'soft' : 'hard',
      });
      continue;
    }
    // Bare ObjectId / string
    const id =
      typeof entry === 'string'
        ? new mongoose.Types.ObjectId(entry)
        : (entry as mongoose.Types.ObjectId);
    out.push({ job: id, edge: 'hard' });
  }
  return out;
}

export function depJobIds(edges: DepEdge[]): mongoose.Types.ObjectId[] {
  return edges.map((e) => e.job);
}

export function depIdStrings(raw: unknown[] | undefined | null): string[] {
  return normalizeDepEdges(raw).map((e) => String(e.job));
}

const SOFT_OK = new Set(['done', 'skipped', 'failed']);
const HARD_OK = new Set(['done']);

/**
 * Ready when every hard dep is done and every soft dep is done/skipped/failed.
 */
export async function depsReadyWithEdges(
  rawDeps: unknown[] | undefined | null,
): Promise<boolean> {
  const edges = normalizeDepEdges(rawDeps);
  if (!edges.length) return true;
  const ids = depJobIds(edges);
  const depDocs = await V2JobModel()
    .find({ _id: { $in: ids } })
    .select({ _id: 1, status: 1 })
    .lean();
  if (depDocs.length !== ids.length) return false;
  const byId = new Map(depDocs.map((d) => [String(d._id), d.status as string]));
  for (const edge of edges) {
    const status = byId.get(String(edge.job));
    if (!status) return false;
    if (edge.edge === 'hard') {
      if (!HARD_OK.has(status)) return false;
    } else if (!SOFT_OK.has(status)) {
      return false;
    }
  }
  return true;
}

/**
 * Mark every job that hard-depends on `failedJobId` as blocked (transitively).
 */
export async function blockHardDependents(
  failedJobId: string,
): Promise<string[]> {
  const Job = V2JobModel();
  const failedOid = new mongoose.Types.ObjectId(failedJobId);
  const blocked: string[] = [];
  const queue = [failedOid];
  const seen = new Set<string>([failedJobId]);

  while (queue.length) {
    const parentId = queue.shift()!;
    // Scan jobs that list this id in depends_on (bare or edge form).
    const candidates = await Job.find({
      status: { $in: ['queued', 'running', 'paused'] },
      $or: [
        { depends_on: parentId },
        { 'depends_on.job': parentId },
      ],
    }).select({ _id: 1, depends_on: 1, status: 1 });

    for (const cand of candidates) {
      const id = String(cand._id);
      if (seen.has(id)) continue;
      const edges = normalizeDepEdges(cand.depends_on as unknown[]);
      const hardHit = edges.some(
        (e) => e.edge === 'hard' && String(e.job) === String(parentId),
      );
      if (!hardHit) continue;
      seen.add(id);
      await Job.updateOne(
        { _id: cand._id },
        {
          $set: {
            status: 'blocked',
            blocked_by: failedOid,
          },
          $unset: { worker_id: 1, lease_expires_at: 1 },
        },
      );
      blocked.push(id);
      queue.push(cand._id as mongoose.Types.ObjectId);
    }
  }
  return blocked;
}

/**
 * Requeue a failed job and all jobs blocked (transitively) by it.
 */
export async function requeueFailedAndUnblock(
  jobId: string,
): Promise<{ requeued: string[] }> {
  const Job = V2JobModel();
  const requeued: string[] = [];
  const root = await Job.findById(jobId);
  if (!root) return { requeued };

  await Job.updateOne(
    { _id: jobId },
    {
      $set: { status: 'queued' },
      $unset: {
        error: 1,
        failure: 1,
        worker_id: 1,
        lease_expires_at: 1,
        blocked_by: 1,
        not_before: 1,
      },
    },
  );
  requeued.push(jobId);

  const queue = [new mongoose.Types.ObjectId(jobId)];
  const seen = new Set<string>([jobId]);

  while (queue.length) {
    const parentId = queue.shift()!;
    const kids = await Job.find({
      status: 'blocked',
      blocked_by: parentId,
    }).select({ _id: 1 });

    for (const kid of kids) {
      const id = String(kid._id);
      if (seen.has(id)) continue;
      seen.add(id);
      await Job.updateOne(
        { _id: kid._id },
        {
          $set: { status: 'queued' },
          $unset: {
            blocked_by: 1,
            error: 1,
            failure: 1,
            worker_id: 1,
            lease_expires_at: 1,
          },
        },
      );
      requeued.push(id);
      queue.push(kid._id as mongoose.Types.ObjectId);
    }
  }

  return { requeued };
}

/** Soft kinds that may be skipped via "كمّل من غيرها". */
export const SOFT_SKIPPABLE_KINDS = new Set([
  'story',
  'page',
  'critic',
  'questions',
  'real_world',
  'micro',
  'daily_use',
  'continuity',
  'lang_check',
  'chat_script',
  'image',
]);
