/**
 * Batch view summary derived from v2_jobs (24 §7).
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2BatchModel, V2JobModel, type V2JobKind } from '@/lib/v2/mongo/models';
import { IMAGE_JOB_KINDS } from '@/lib/v2/generation/lesson/graph';
import { LESSON_TEXT_KINDS } from '@/lib/v2/generation/prepare/lessonDag';
import { DRAIN_STALE_WARN_MS } from './concurrency';
import { messageEgForCode } from './failures';
import type { V2JobFailureCode } from '@/lib/v2/mongo/models';

function heartbeatAlive(
  until: Date | string | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (until == null) return false;
  const t = typeof until === 'string' ? Date.parse(until) : until.getTime();
  return Number.isFinite(t) && t > nowMs;
}

export type StageChipStatus =
  | 'done'
  | 'running'
  | 'waiting'
  | 'failed'
  | 'blocked'
  | 'skipped'
  | 'cancelled'
  | 'paused';

export type StageChip = {
  kind: string;
  page_id?: string | null;
  job_id?: string;
  status: StageChipStatus;
  blocked_by?: string | null;
};

export type DayBatchRow = {
  day: number;
  chips: StageChip[];
  images_done: number;
  images_total: number;
  day_status:
    | 'ready'
    | 'ready_with_warnings'
    | 'blocked'
    | 'running'
    | 'waiting'
    | 'lint_skipped'
    | 'paused';
  lint_errors?: string[];
};

export type BatchFailureItem = {
  job_id: string;
  batch_id: string;
  day: number;
  kind: string;
  page_id?: string | null;
  status: 'failed' | 'blocked';
  message_eg: string;
  code?: string;
  detail?: string | null;
  attempt?: number;
  at?: string | null;
  blocked_by?: string | null;
  blocked_by_kind?: string | null;
  raw_output?: unknown;
  soft_skippable: boolean;
};

export type BatchSummary = {
  id: string;
  status: string;
  target_lang: string;
  days: number[];
  include_images: boolean;
  cost_usd: number;
  estimate_usd?: number | null;
  estimate_images?: number | null;
  created_at?: string | null;
  created_by?: string | null;
  capped?: boolean;
  cap_message?: string | null;
  counts: {
    done_days: number;
    running_days: number;
    problem_days: number;
    waiting_days: number;
  };
  days_rows: DayBatchRow[];
  failures: BatchFailureItem[];
  drain: {
    text_alive: boolean;
    images_alive: boolean;
    text_at?: string | null;
    images_at?: string | null;
    stale_queued: boolean;
  };
  lint_skipped: Array<{ day: number; lint_errors: string[] }>;
  joined_days: number[];
};

const STAGE_ORDER = [
  'items',
  'story',
  'outline',
  'page',
  'questions',
  'real_world',
  'micro',
  'daily_use',
  'critic',
  'continuity',
  'lang_check',
  'assemble',
] as const;

function chipStatus(status: string): StageChipStatus {
  if (status === 'done') return 'done';
  if (status === 'running') return 'running';
  if (status === 'failed') return 'failed';
  if (status === 'blocked') return 'blocked';
  if (status === 'skipped') return 'skipped';
  if (status === 'cancelled') return 'cancelled';
  if (status === 'paused') return 'paused';
  return 'waiting';
}

export async function getBatchSummary(batchId: string): Promise<BatchSummary | null> {
  if (!mongoConfigured()) return null;
  await connectMongo();
  const batch = await V2BatchModel().findOne({ id: batchId }).lean();
  if (!batch) return null;

  const jobs = await V2JobModel()
    .find({ batch_id: batchId })
    .sort({ day: 1, kind: 1, page_index: 1 })
    .lean();

  const lintSkipped = (batch.lint_skipped ?? []) as Array<{
    day: number;
    lint_errors?: string[];
    errors?: string[];
  }>;
  const lintByDay = new Map(
    lintSkipped.map((l) => [l.day, l.lint_errors ?? l.errors ?? []]),
  );

  const days = (batch.days as number[]) ?? [];
  const days_rows: DayBatchRow[] = [];
  let done_days = 0;
  let running_days = 0;
  let problem_days = 0;
  let waiting_days = 0;

  for (const day of days) {
    if (lintByDay.has(day)) {
      days_rows.push({
        day,
        chips: [],
        images_done: 0,
        images_total: 0,
        day_status: 'lint_skipped',
        lint_errors: lintByDay.get(day),
      });
      problem_days += 1;
      continue;
    }

    const dayJobs = jobs.filter((j) => j.day === day);
    const chips: StageChip[] = [];
    for (const kind of STAGE_ORDER) {
      const kindJobs = dayJobs.filter((j) => j.kind === kind);
      if (!kindJobs.length) {
        chips.push({ kind, status: 'waiting' });
        continue;
      }
      for (const j of kindJobs) {
        chips.push({
          kind: j.kind as string,
          page_id: (j as { page_id?: string }).page_id ?? null,
          job_id: String(j._id),
          status: chipStatus(j.status as string),
          blocked_by: (j as { blocked_by?: unknown }).blocked_by
            ? String((j as { blocked_by: unknown }).blocked_by)
            : null,
        });
      }
    }

    const imgJobs = dayJobs.filter((j) =>
      IMAGE_JOB_KINDS.includes(j.kind as V2JobKind),
    );
    const images_total = imgJobs.filter((j) => j.kind === 'image').length;
    const images_done = imgJobs.filter(
      (j) => j.kind === 'image' && j.status === 'done',
    ).length;

    const assemble = dayJobs.find((j) => j.kind === 'assemble');
    const hardFailed = dayJobs.some(
      (j) =>
        (j.status === 'failed' || j.status === 'blocked') &&
        ['items', 'outline', 'assemble'].includes(j.kind as string),
    );
    const softFailed = dayJobs.some(
      (j) =>
        j.status === 'failed' &&
        !['items', 'outline', 'assemble'].includes(j.kind as string),
    );
    const anyRunning = dayJobs.some((j) => j.status === 'running');
    const anyQueued = dayJobs.some((j) => j.status === 'queued');
    const anyPaused = dayJobs.some((j) => j.status === 'paused');
    const anyBlocked = dayJobs.some((j) => j.status === 'blocked');

    let day_status: DayBatchRow['day_status'] = 'waiting';
    if (hardFailed) {
      day_status = 'blocked';
      problem_days += 1;
    } else if (assemble?.status === 'done' && softFailed) {
      day_status = 'ready_with_warnings';
      done_days += 1;
    } else if (assemble?.status === 'done') {
      day_status = 'ready';
      done_days += 1;
    } else if (anyRunning) {
      day_status = 'running';
      running_days += 1;
    } else if (anyQueued || anyBlocked) {
      day_status = 'waiting';
      waiting_days += 1;
      if (dayJobs.some((j) => j.status === 'failed' || j.status === 'blocked')) {
        problem_days += 1;
      }
    } else if (anyPaused) {
      day_status = 'paused';
      waiting_days += 1;
    }

    days_rows.push({
      day,
      chips,
      images_done,
      images_total,
      day_status,
    });
  }

  const jobById = new Map(jobs.map((j) => [String(j._id), j]));
  const failures: BatchFailureItem[] = [];
  for (const j of jobs) {
    if (j.status !== 'failed' && j.status !== 'blocked') continue;
    const failure = (j as { failure?: {
      code: V2JobFailureCode;
      message_eg: string;
      detail?: string;
      attempt?: number;
      at?: Date;
      raw_output?: unknown;
    } }).failure;
    const blockedBy = (j as { blocked_by?: unknown }).blocked_by
      ? String((j as { blocked_by: unknown }).blocked_by)
      : null;
    const blocker = blockedBy ? jobById.get(blockedBy) : null;
    failures.push({
      job_id: String(j._id),
      batch_id: batchId,
      day: j.day as number,
      kind: j.kind as string,
      page_id: (j as { page_id?: string }).page_id ?? null,
      status: j.status as 'failed' | 'blocked',
      message_eg:
        failure?.message_eg ??
        (j.error as string) ??
        (blockedBy
          ? `مستني «${(blocker?.kind as string) ?? 'خطوة'}» اللي فشلت`
          : messageEgForCode('unknown')),
      code: failure?.code,
      detail: failure?.detail ?? (j.error as string) ?? null,
      attempt: failure?.attempt,
      at: failure?.at ? new Date(failure.at).toISOString() : null,
      blocked_by: blockedBy,
      blocked_by_kind: (blocker?.kind as string) ?? null,
      raw_output: failure?.raw_output,
      soft_skippable: ![
        'items',
        'outline',
        'assemble',
        'image_specs',
      ].includes(j.kind as string),
    });
  }

  const hb = (batch as {
    drain_heartbeat?: {
      text?: { until?: Date; at?: Date };
      images?: { until?: Date; at?: Date };
    };
  }).drain_heartbeat;
  const text_alive = heartbeatAlive(hb?.text?.until);
  const images_alive = heartbeatAlive(hb?.images?.until);
  const lastAt = Math.max(
    hb?.text?.at ? new Date(hb.text.at).getTime() : 0,
    hb?.images?.at ? new Date(hb.images.at).getTime() : 0,
  );
  const queuedLeft = await V2JobModel().countDocuments({
    batch_id: batchId,
    status: 'queued',
  });
  const stale_queued =
    queuedLeft > 0 &&
    !text_alive &&
    !images_alive &&
    (lastAt === 0 || Date.now() - lastAt > DRAIN_STALE_WARN_MS);

  const costAgg = await V2JobModel().aggregate([
    { $match: { batch_id: batchId } },
    { $group: { _id: null, sum: { $sum: '$usd_estimate' } } },
  ]);
  const cost_usd =
    Math.round((costAgg[0]?.sum ?? Number(batch.cost_usd) ?? 0) * 1000) / 1000;

  return {
    id: batch.id as string,
    status: batch.status as string,
    target_lang: batch.target_lang as string,
    days,
    include_images: Boolean(batch.include_images),
    cost_usd,
    estimate_usd: (batch as { estimate_usd?: number }).estimate_usd ?? null,
    estimate_images: (batch as { estimate_images?: number }).estimate_images ?? null,
    created_at: (batch as { createdAt?: Date }).createdAt
      ? new Date((batch as { createdAt: Date }).createdAt).toISOString()
      : null,
    created_by: (batch as { created_by?: string }).created_by ?? null,
    capped: Boolean((batch as { capped?: boolean }).capped),
    cap_message: (batch as { cap_message?: string }).cap_message ?? null,
    counts: { done_days, running_days, problem_days, waiting_days },
    days_rows,
    failures,
    drain: {
      text_alive,
      images_alive,
      text_at: hb?.text?.at
        ? new Date(hb.text.at).toISOString()
        : null,
      images_at: hb?.images?.at
        ? new Date(hb.images.at).toISOString()
        : null,
      stale_queued,
    },
    lint_skipped: lintSkipped.map((l) => ({
      day: l.day,
      lint_errors: l.lint_errors ?? l.errors ?? [],
    })),
    joined_days: ((batch as { joined_days?: number[] }).joined_days ?? []),
  };
}

export async function listBatches(limit = 20): Promise<
  Array<{
    id: string;
    status: string;
    days: number[];
    cost_usd: number;
    created_at?: string | null;
    include_images: boolean;
  }>
> {
  if (!mongoConfigured()) return [];
  await connectMongo();
  const docs = await V2BatchModel()
    .find({})
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();
  return docs.map((b) => ({
    id: b.id as string,
    status: b.status as string,
    days: (b.days as number[]) ?? [],
    cost_usd: Number(b.cost_usd) || 0,
    created_at: (b as { createdAt?: Date }).createdAt
      ? new Date((b as { createdAt: Date }).createdAt).toISOString()
      : null,
    include_images: Boolean(b.include_images),
  }));
}

/** Failed/blocked steps across running/paused batches for محتاج منك. */
export async function listNeedsAttentionFailures(limit = 50): Promise<
  BatchFailureItem[]
> {
  if (!mongoConfigured()) return [];
  await connectMongo();
  const batches = await V2BatchModel()
    .find({ status: { $in: ['running', 'paused'] } })
    .select({ id: 1 })
    .lean();
  const ids = batches.map((b) => b.id as string);
  if (!ids.length) return [];
  const out: BatchFailureItem[] = [];
  for (const id of ids.slice(0, 10)) {
    const s = await getBatchSummary(id);
    if (s) out.push(...s.failures);
  }
  return out.slice(0, limit);
}

void LESSON_TEXT_KINDS;
