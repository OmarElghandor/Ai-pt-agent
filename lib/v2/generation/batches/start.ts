/**
 * Start a persisted bulk generation batch (24 §3 / §6.1).
 * Returns in under 2s — drains start via after() / kickDrain.
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2BatchModel, V2JobModel } from '@/lib/v2/mongo/models';
import { enqueueGenerateLesson } from '@/lib/v2/generation/jobs';
import { checkPrepareCostCap } from '@/lib/v2/generation/prepare/costCap';
import { estimateBatch, type BatchEstimate } from './estimate';
import { lintDaysForBatch, type DayLintResult } from './lint';

export type StartBatchOpts = {
  days: number[];
  targetLang?: string;
  includeImages?: boolean;
  createdBy?: string;
  /** Skip python lint; use this partition (tests). */
  lintResults?: DayLintResult[];
  /** Skip estimate (tests). */
  estimate?: BatchEstimate;
};

export type StartBatchResult = {
  batch_id: string;
  status: 'running';
  queued_days: number[];
  joined_days: number[];
  lint_skipped: Array<{ day: number; lint_errors: string[] }>;
  estimate: BatchEstimate;
  capped?: boolean;
  cap_message?: string;
};

function newBatchId(days: number[]): string {
  const from = Math.min(...days);
  const to = Math.max(...days);
  return `batch-${from}-${to}-${Date.now().toString(36)}`;
}

async function dayHasActiveRun(
  day: number,
  targetLang: string,
): Promise<{ active: boolean; batchId?: string }> {
  const running = await V2JobModel()
    .findOne({
      day,
      target_lang: targetLang,
      status: { $in: ['queued', 'running'] },
      kind: {
        $in: [
          'items',
          'story',
          'outline',
          'page',
          'critic',
          'questions',
          'micro',
          'daily_use',
          'real_world',
          'continuity',
          'assemble',
          'lang_check',
        ],
      },
    })
    .select({ batch_id: 1 })
    .lean();
  if (!running) return { active: false };
  return {
    active: true,
    batchId: (running as { batch_id?: string }).batch_id,
  };
}

/**
 * Create v2_batches, lint, estimate, enqueue each OK day. Does NOT wait for generation.
 */
export async function startBatch(
  opts: StartBatchOpts,
): Promise<StartBatchResult> {
  if (!mongoConfigured()) throw new Error('MongoDB not configured');
  await connectMongo();

  const days = [...new Set(opts.days)]
    .filter((d) => Number.isFinite(d) && d >= 1)
    .sort((a, b) => a - b);
  if (!days.length) throw new Error('no days');

  const target_lang = opts.targetLang ?? 'pt-PT';
  const include_images = opts.includeImages !== false;

  const lintResults =
    opts.lintResults ?? lintDaysForBatch({ days });
  const lint_skipped = lintResults
    .filter((r) => !r.ok)
    .map((r) => ({ day: r.day, lint_errors: r.errors }));
  const lintOkDays = new Set(lintResults.filter((r) => r.ok).map((r) => r.day));

  const estimate =
    opts.estimate ??
    (await estimateBatch({
      days: days.filter((d) => lintOkDays.has(d)),
      targetLang: target_lang,
      includeImages: include_images,
    }));

  const cap = await checkPrepareCostCap();
  if (!cap.ok) {
    const batch_id = newBatchId(days);
    await V2BatchModel().create({
      id: batch_id,
      target_lang,
      days,
      include_images,
      status: 'paused',
      created_by: opts.createdBy,
      cost_usd: 0,
      estimate_usd: estimate.total_usd,
      estimate_images: estimate.images_planned,
      lint_skipped,
      joined_days: [],
      capped: true,
      cap_message: cap.reason ?? 'وقف عند الحد',
    });
    return {
      batch_id,
      status: 'running',
      queued_days: [],
      joined_days: [],
      lint_skipped,
      estimate,
      capped: true,
      cap_message: cap.reason ?? 'وقف عند الحد',
    };
  }

  const batch_id = newBatchId(days);
  const queued_days: number[] = [];
  const joined_days: number[] = [];

  await V2BatchModel().create({
    id: batch_id,
    target_lang,
    days,
    include_images,
    status: 'running',
    created_by: opts.createdBy,
    cost_usd: 0,
    estimate_usd: estimate.total_usd,
    estimate_images: estimate.images_planned,
    lint_skipped,
    joined_days: [],
  });

  for (const day of days) {
    if (!lintOkDays.has(day)) continue;
    const active = await dayHasActiveRun(day, target_lang);
    if (active.active) {
      joined_days.push(day);
      if (active.batchId) {
        // Tag existing jobs with this batch for visibility
        await V2JobModel().updateMany(
          {
            day,
            target_lang,
            status: { $in: ['queued', 'running', 'blocked'] },
            $or: [{ batch_id: { $exists: false } }, { batch_id: null }],
          },
          { $set: { batch_id } },
        );
      }
      continue;
    }
    await enqueueGenerateLesson({
      day,
      targetLang: target_lang,
      batchId: batch_id,
    });
    queued_days.push(day);
  }

  await V2BatchModel().updateOne(
    { id: batch_id },
    { $set: { joined_days } },
  );

  return {
    batch_id,
    status: 'running',
    queued_days,
    joined_days,
    lint_skipped,
    estimate,
  };
}
