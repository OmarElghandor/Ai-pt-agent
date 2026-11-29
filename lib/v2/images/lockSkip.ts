import { V2ImageModel, V2JobModel } from '@/lib/v2/mongo/models';
import type { GenerateOneResult } from './generateOne';
import { getImageByKey } from './generateOne';

const REQUEUE_DELAY_MS = 15_000;

export type LockSkipResolution =
  | { action: 'reuse'; result: GenerateOneResult }
  | { action: 'requeue'; delayMs: number }
  | { action: 'skip'; result: GenerateOneResult };

/**
 * Resolve a generateContentImage lock skip without force-regenerating.
 * - ready/flagged with URL → reuse
 * - generating (fresh) → requeue job after delay
 * - otherwise → soft skip
 */
export async function resolveLockSkip(opts: {
  key: string;
  jobId?: string;
  skipped: GenerateOneResult;
}): Promise<LockSkipResolution> {
  const current = (await getImageByKey(opts.key)) ?? opts.skipped.doc;
  const status = current.status;
  const hasUrl = typeof current.url === 'string' && Boolean(current.url);

  if ((status === 'ready' || status === 'flagged') && hasUrl) {
    return {
      action: 'reuse',
      result: {
        doc: current,
        skipped: false,
        reason: 'reused after lock skip',
      },
    };
  }

  if (status === 'generating' && opts.jobId) {
    const notBefore = new Date(Date.now() + REQUEUE_DELAY_MS);
    await V2JobModel().updateOne(
      { _id: opts.jobId },
      {
        $set: {
          status: 'queued',
          not_before: notBefore,
          error: 'waiting on lock',
        },
        $unset: {
          worker_id: 1,
          lease_expires_at: 1,
          finished_at: 1,
        },
      },
    );
    return { action: 'requeue', delayMs: REQUEUE_DELAY_MS };
  }

  return { action: 'skip', result: opts.skipped };
}

/** True when another worker still holds a fresh generating lock. */
export async function isFreshGenerating(key: string): Promise<boolean> {
  const doc = await V2ImageModel()
    .findOne({ key })
    .select({ status: 1, generating_started_at: 1 })
    .lean();
  return doc?.status === 'generating';
}
