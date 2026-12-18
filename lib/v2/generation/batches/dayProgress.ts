/**
 * Compact per-day generation chips for the lessons admin table.
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2BatchModel, V2JobModel } from '@/lib/v2/mongo/models';
import { getBatchSummary, type StageChip } from './summary';

export type DayGenProgress = {
  day: number;
  batch_id?: string | null;
  day_status:
    | 'ready'
    | 'ready_with_warnings'
    | 'blocked'
    | 'running'
    | 'waiting'
    | 'lint_skipped'
    | 'idle'
    | 'paused';
  chips: StageChip[];
  images_done?: number;
  images_total?: number;
  running_kind?: string | null;
  can_pause: boolean;
  can_resume: boolean;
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

const OPEN_STATUSES = [
  'queued',
  'running',
  'blocked',
  'paused',
  'failed',
] as const;

function chipStatus(status: string): StageChip['status'] {
  if (status === 'done') return 'done';
  if (status === 'running') return 'running';
  if (status === 'failed') return 'failed';
  if (status === 'blocked') return 'blocked';
  if (status === 'skipped') return 'skipped';
  if (status === 'cancelled') return 'cancelled';
  if (status === 'paused') return 'paused';
  return 'waiting';
}

function withControls(
  progress: Omit<DayGenProgress, 'can_pause' | 'can_resume'>,
): DayGenProgress {
  const statuses = progress.chips.map((c) => c.status);
  const can_pause = statuses.some((s) =>
    ['waiting', 'running', 'blocked'].includes(s),
  );
  const can_resume =
    progress.day_status === 'paused' || statuses.some((s) => s === 'paused');
  return { ...progress, can_pause, can_resume };
}

function progressFromJobs(
  day: number,
  dayJobs: Array<Record<string, unknown>>,
): DayGenProgress {
  const chips: StageChip[] = [];
  for (const kind of STAGE_ORDER) {
    const kindJobs = dayJobs.filter((j) => j.kind === kind);
    if (!kindJobs.length) continue;
    for (const kj of kindJobs) {
      chips.push({
        kind: kj.kind as string,
        page_id: (kj.page_id as string | undefined) ?? null,
        job_id: String(kj._id),
        status: chipStatus(kj.status as string),
        blocked_by: kj.blocked_by ? String(kj.blocked_by) : null,
      });
    }
  }

  const running = dayJobs.find((j) => j.status === 'running');
  const anyOpen = dayJobs.some((j) =>
    ['queued', 'running', 'blocked'].includes(j.status as string),
  );
  const anyPaused = dayJobs.some((j) => j.status === 'paused');
  const anyFailed = dayJobs.some((j) => j.status === 'failed');

  let day_status: DayGenProgress['day_status'] = 'idle';
  if (running) day_status = 'running';
  else if (anyOpen) day_status = 'waiting';
  else if (anyPaused) day_status = 'paused';
  else if (anyFailed) day_status = 'blocked';

  return withControls({
    day,
    batch_id: (dayJobs[0]?.batch_id as string | undefined) ?? null,
    day_status,
    chips,
    running_kind: (running?.kind as string) ?? null,
  });
}

/**
 * Active running/paused batches for a language (newest first).
 */
export async function listActiveBatches(targetLang = 'pt-PT') {
  if (!mongoConfigured()) return [];
  await connectMongo();
  return V2BatchModel()
    .find({
      status: { $in: ['running', 'paused'] },
      target_lang: targetLang,
    })
    .sort({ createdAt: -1 })
    .select({ id: 1, status: 1, days: 1 })
    .lean();
}

/**
 * Build chip maps for days that have open batch jobs, paused jobs, or an active batch.
 * Merges non-batch single-day DAGs even when a batch is also active.
 */
export async function getDaysGenProgress(opts?: {
  targetLang?: string;
  days?: number[];
}): Promise<{
  byDay: Record<number, DayGenProgress>;
  active_batch_id: string | null;
  active_batch_status: string | null;
  /** Full summary for the primary active batch (avoids a second fetch). */
  active_batch: Awaited<ReturnType<typeof getBatchSummary>>;
  /** Union of days across all running/paused batches (for UI locks). */
  locked_days: number[];
}> {
  const targetLang = opts?.targetLang ?? 'pt-PT';
  const byDay: Record<number, DayGenProgress> = {};
  if (!mongoConfigured()) {
    return {
      byDay,
      active_batch_id: null,
      active_batch_status: null,
      active_batch: null,
      locked_days: [],
    };
  }
  await connectMongo();

  let active_batch_id: string | null = null;
  let active_batch_status: string | null = null;
  let active_batch: Awaited<ReturnType<typeof getBatchSummary>> = null;

  const active = await listActiveBatches(targetLang);
  const locked = new Set<number>();
  for (const b of active) {
    for (const d of (b.days as number[]) ?? []) locked.add(d);
  }
  const locked_days = [...locked].sort((a, b) => a - b);

  const primary = active[0] ?? null;
  if (primary) {
    const summary = await getBatchSummary(primary.id as string);
    if (summary) {
      active_batch = summary;
      active_batch_id = summary.id;
      active_batch_status = summary.status;
      for (const row of summary.days_rows) {
        if (opts?.days && !opts.days.includes(row.day)) continue;
        const running = row.chips.find((c) => c.status === 'running');
        byDay[row.day] = withControls({
          day: row.day,
          batch_id: summary.id,
          day_status: row.day_status,
          chips: row.chips,
          images_done: row.images_done,
          images_total: row.images_total,
          running_kind: running?.kind ?? null,
        });
      }
    }
  }

  // Merge open/paused jobs for days not covered (or single-day without batch).
  const jobFilter: Record<string, unknown> = {
    target_lang: targetLang,
    status: { $in: [...OPEN_STATUSES] },
    kind: { $in: [...STAGE_ORDER] },
  };
  if (opts?.days?.length) jobFilter.day = { $in: opts.days };

  const jobs = await V2JobModel()
    .find(jobFilter)
    .sort({ createdAt: -1 })
    .select({
      _id: 1,
      day: 1,
      kind: 1,
      status: 1,
      version: 1,
      batch_id: 1,
      page_id: 1,
      blocked_by: 1,
    })
    .limit(800)
    .lean();

  const daysSeen = new Set<number>();
  for (const j of jobs) {
    daysSeen.add(j.day as number);
  }

  for (const day of daysSeen) {
    if (opts?.days && !opts.days.includes(day)) continue;

    const dayJobs = jobs.filter((j) => j.day === day) as Array<
      Record<string, unknown>
    >;
    const versions = [
      ...new Set(
        dayJobs
          .map((j) => j.version as number | undefined)
          .filter((v): v is number => typeof v === 'number'),
      ),
    ].sort((a, b) => b - a);
    const latestVersion = versions[0];
    const scoped =
      latestVersion != null
        ? dayJobs.filter((j) => j.version === latestVersion)
        : dayJobs;

    if (byDay[day]) {
      // Refresh chip statuses from live jobs (covers per-day pause).
      const byId = new Map(scoped.map((j) => [String(j._id), j]));
      const chips = byDay[day].chips.map((c) => {
        const match = c.job_id ? byId.get(c.job_id) : undefined;
        if (!match) return c;
        return { ...c, status: chipStatus(match.status as string) };
      });
      const anyRunning = scoped.some((j) => j.status === 'running');
      const anyOpen = scoped.some((j) =>
        ['queued', 'running', 'blocked'].includes(j.status as string),
      );
      const anyPaused = scoped.some((j) => j.status === 'paused');
      let day_status = byDay[day].day_status;
      if (
        day_status !== 'ready' &&
        day_status !== 'ready_with_warnings' &&
        day_status !== 'lint_skipped'
      ) {
        if (anyRunning) day_status = 'running';
        else if (anyOpen) day_status = day_status === 'blocked' ? 'blocked' : 'waiting';
        else if (anyPaused) day_status = 'paused';
      }
      byDay[day] = withControls({
        ...byDay[day],
        day_status,
        chips,
        running_kind:
          (scoped.find((j) => j.status === 'running')?.kind as string) ?? null,
      });
      continue;
    }

    byDay[day] = progressFromJobs(day, scoped);
  }

  return {
    byDay,
    active_batch_id,
    active_batch_status,
    active_batch,
    locked_days,
  };
}
