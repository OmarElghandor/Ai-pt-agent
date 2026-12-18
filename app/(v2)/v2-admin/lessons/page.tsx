'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';

type GenChip = {
  kind: string;
  page_id?: string | null;
  job_id?: string;
  status: string;
};

type DayGen = {
  day: number;
  batch_id?: string | null;
  day_status: string;
  chips: GenChip[];
  images_done?: number;
  images_total?: number;
  running_kind?: string | null;
  can_pause?: boolean;
  can_resume?: boolean;
};

function dayHasActiveGen(gen: DayGen | null | undefined): boolean {
  if (!gen) return false;
  if (
    ['running', 'waiting', 'paused', 'blocked'].includes(gen.day_status)
  ) {
    return true;
  }
  return gen.chips.some((c) =>
    ['running', 'waiting', 'paused', 'blocked', 'failed'].includes(c.status),
  );
}

type DayRow = {
  day: number;
  week: number;
  title_tl: string;
  title_ar: string;
  situation_eg: string;
  example_tl: string;
  is_story: boolean;
  can_generate: boolean;
  status: string | null;
  version: number | null;
  flagged: boolean;
  cost: { total_usd_estimate?: number } | null;
  gen?: DayGen | null;
};

type ActiveBatchSummary = {
  id: string;
  status: string;
  days: number[];
  cost_usd: number;
  counts: {
    done_days: number;
    running_days: number;
    problem_days: number;
    waiting_days: number;
  };
  drain?: { stale_queued?: boolean; text_alive?: boolean; images_alive?: boolean };
};

const CHIP_CLASS: Record<string, string> = {
  done: 'bg-emerald-100 text-emerald-900',
  running: 'bg-sky-100 text-sky-900',
  waiting: 'bg-v2-paper text-v2-ink-muted border border-v2-rule',
  failed: 'bg-red-100 text-red-900',
  blocked: 'bg-zinc-200 text-zinc-700',
  skipped: 'bg-amber-50 text-amber-900',
  cancelled: 'bg-zinc-100 text-zinc-500',
  paused: 'bg-amber-100 text-amber-950',
};

type PreviewPayload = {
  day: number;
  version: number;
  status: string;
  meta: unknown;
  lesson: {
    lesson: { id: string; situation?: { tl: string; eg: string }; pages: string[] };
    items: {
      id: string;
      type: string;
      tl?: string;
      ar?: string;
      say?: string;
    }[];
    pages: {
      id: string;
      preset?: string;
      mode?: string;
      title?: unknown;
      blocks?: unknown[];
    }[];
  };
};

type JobRow = {
  id: string;
  kind: string;
  page_index: number | null;
  page_id: string | null;
  status: string;
  input_hash: string | null;
  progress: {
    tokens?: {
      system?: number;
      input?: number;
      output?: number;
      example_tokens?: number;
    };
    over_budget?: boolean;
    timing?: { duration_ms?: number };
    current_prompt?: {
      label?: string;
      kind?: string;
      model?: string;
      provider?: string;
      started_at?: string;
    };
  } | null;
  error: string | null;
  depends_on: string[];
};

type GenerationProgress = {
  day: number;
  job: { id: string | null; status: string; version: number | null; error: string | null } | null;
  jobs?: JobRow[];
  version: number | null;
  text_ready: boolean;
  flagged: boolean;
  stale_count?: number;
  cost: { total_usd_estimate?: number } | null;
};

type BusyKind =
  | 'generate'
  | 'questions'
  | 'story'
  | 'images'
  | 'warm'
  | 'status'
  | 'rerun'
  | 'item'
  | null;

function jobStatusMark(s: string | undefined): string {
  if (s === 'done') return '✓';
  if (s === 'failed') return '✗';
  if (s === 'stale') return '↻';
  if (s === 'running') return '…';
  if (s === 'queued') return '○';
  return '—';
}

/** Prefer a zero-dep queued root (e.g. items) over alphabetical first (assemble). */
function nextQueuedJob(jobs: JobRow[]): JobRow | undefined {
  return (
    jobs.find(
      (j) => j.status === 'queued' && (j.depends_on?.length ?? 0) === 0,
    ) ?? jobs.find((j) => j.status === 'queued')
  );
}

export default function V2AdminPage() {
  const [days, setDays] = useState<DayRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busyDay, setBusyDay] = useState<number | null>(null);
  const [busyKind, setBusyKind] = useState<BusyKind>(null);
  /** Day whose DAG poll is in flight (does not lock Rerun). */
  const [pollingDay, setPollingDay] = useState<number | null>(null);
  const [preview, setPreview] = useState<PreviewPayload | null>(null);
  const [progress, setProgress] = useState<GenerationProgress | null>(null);
  const [jobGraphDay, setJobGraphDay] = useState<number | null>(null);
  const [jobGraph, setJobGraph] = useState<JobRow[]>([]);
  const [editItemId, setEditItemId] = useState<string>('');
  const [editField, setEditField] = useState<'tl' | 'ar'>('ar');
  const [editValue, setEditValue] = useState('');
  const [mounted, setMounted] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const pollAbort = useRef(false);
  const [prepareFrom, setPrepareFrom] = useState(35);
  const [prepareTo, setPrepareTo] = useState(40);
  const [prepareRunId, setPrepareRunId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [activeBatch, setActiveBatch] = useState<ActiveBatchSummary | null>(
    null,
  );
  const [dayControlBusy, setDayControlBusy] = useState<number | null>(null);
  /** Batch id from overlapping_batch 409 — offer cancel. */
  const [overlapBatchId, setOverlapBatchId] = useState<string | null>(null);

  const refresh = useCallback(async (opts?: { quiet?: boolean }) => {
    if (!opts?.quiet) {
      setError(null);
      setLoadingList(true);
    }
    try {
      const res = await fetch('/api/v2/admin/lessons');
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        if (!opts?.quiet) {
          setError(body.error ?? `HTTP ${res.status}`);
          setDays([]);
        }
        return;
      }
      const data = (await res.json()) as {
        days: DayRow[];
        warning?: string;
        active_batch_id?: string | null;
        active_batch_status?: string | null;
        active_batch?: ActiveBatchSummary | null;
      };
      setDays(Array.isArray(data.days) ? data.days : []);
      if (data.active_batch) {
        setActiveBatch(data.active_batch);
        setPrepareRunId(data.active_batch.id);
      } else if (data.active_batch_id) {
        setPrepareRunId(data.active_batch_id);
      } else {
        setActiveBatch(null);
        if (!batchBusy) setPrepareRunId(null);
      }
      if (data.warning && !opts?.quiet) {
        setMessage(`Loaded plan; Mongo: ${data.warning}`);
      }
    } catch (err) {
      if (!opts?.quiet) {
        setError(err instanceof Error ? err.message : 'Failed to load days');
        setDays([]);
      }
    } finally {
      if (!opts?.quiet) setLoadingList(false);
    }
  }, [batchBusy]);

  useEffect(() => {
    setMounted(true);
    void refresh();
  }, [refresh]);

  useEffect(() => {
    return () => {
      pollAbort.current = true;
    };
  }, []);

  const anyDayGenerating = days.some((d) => dayHasActiveGen(d.gen));
  const batchStatus = activeBatch?.status;
  const drainTextAlive = Boolean(activeBatch?.drain?.text_alive);
  const drainImagesAlive = Boolean(activeBatch?.drain?.images_alive);
  const lastDrainKickRef = useRef(0);

  // Poll lessons list while a batch or any day is generating; kick drain sparingly
  useEffect(() => {
    const batchActive = batchStatus === 'running' || batchStatus === 'paused';
    if (!prepareRunId && !batchActive && !anyDayGenerating) return;
    let cancelled = false;
    let inFlight = false;
    const DRAIN_KICK_MIN_MS = 60_000;

    const maybeKickDrain = () => {
      if (!prepareRunId || batchStatus !== 'running') return;
      if (drainTextAlive || drainImagesAlive) return;
      const now = Date.now();
      if (now - lastDrainKickRef.current < DRAIN_KICK_MIN_MS) return;
      lastDrainKickRef.current = now;
      void fetch('/api/v2/admin/batches/drain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batch_id: prepareRunId, pool: 'all' }),
      }).catch(() => {
        /* network / navigation — avoid unhandledRejection */
      });
    };

    const tick = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        await refresh({ quiet: true });
        if (!cancelled) maybeKickDrain();
      } finally {
        inFlight = false;
      }
    };
    void tick();
    const pollId = window.setInterval(() => void tick(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(pollId);
    };
  }, [
    prepareRunId,
    batchStatus,
    drainTextAlive,
    drainImagesAlive,
    anyDayGenerating,
    refresh,
  ]);

  async function pauseDay(day: number) {
    setDayControlBusy(day);
    setError(null);
    try {
      const res = await fetch(`/api/v2/admin/lessons/${day}/pause`, {
        method: 'POST',
      });
      const body = (await res.json()) as {
        error?: string;
        ok?: boolean;
        paused_jobs?: number;
      };
      if (!res.ok) {
        setError(body.error ?? `pause ${res.status}`);
        return;
      }
      setMessage(
        body.paused_jobs
          ? `اتوقف يوم ${day} (${body.paused_jobs} خطوة)`
          : `يوم ${day}: مفيش خطوات تتوقف`,
      );
      await refresh({ quiet: true });
    } finally {
      setDayControlBusy(null);
    }
  }

  async function resumeDay(day: number) {
    setDayControlBusy(day);
    setError(null);
    try {
      const res = await fetch(`/api/v2/admin/lessons/${day}/resume`, {
        method: 'POST',
      });
      const body = (await res.json()) as {
        error?: string;
        ok?: boolean;
        resumed_jobs?: number;
      };
      if (!res.ok) {
        setError(body.error ?? `resume ${res.status}`);
        return;
      }
      setMessage(
        body.resumed_jobs
          ? `كمّلنا يوم ${day} (${body.resumed_jobs} خطوة)`
          : `يوم ${day}: مفيش خطوات تتكمل`,
      );
      await refresh({ quiet: true });
    } finally {
      setDayControlBusy(null);
    }
  }

  async function retryFailedDay(day: number) {
    setDayControlBusy(day);
    setError(null);
    try {
      const res = await fetch(`/api/v2/admin/lessons/${day}/retry-failed`, {
        method: 'POST',
      });
      const body = (await res.json()) as {
        error?: string;
        ok?: boolean;
        requeued?: string[];
      };
      if (!res.ok) {
        setError(body.error ?? `retry-failed ${res.status}`);
        return;
      }
      const n = body.requeued?.length ?? 0;
      setMessage(
        n > 0
          ? `أعدنا ${n} خطوة فاشلة ليوم ${day}`
          : `يوم ${day}: مفيش خطوات فاشلة`,
      );
      await refresh({ quiet: true });
    } finally {
      setDayControlBusy(null);
    }
  }

  function dayHasFailedSteps(gen: DayGen | null | undefined): boolean {
    if (!gen) return false;
    if (gen.day_status === 'blocked') return true;
    return gen.chips.some((c) => c.status === 'failed' || c.status === 'blocked');
  }

  async function cancelActiveBatch(batchId: string) {
    setBatchBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/v2/admin/batches/${encodeURIComponent(batchId)}/cancel`,
        { method: 'POST' },
      );
      const body = (await res.json()) as {
        error?: string;
        cancelled_jobs?: number;
      };
      if (!res.ok) {
        setError(body.error ?? `cancel ${res.status}`);
        return;
      }
      setOverlapBatchId(null);
      setPrepareRunId(null);
      setActiveBatch(null);
      setMessage(
        body.cancelled_jobs != null
          ? `اتلغت الدفعة واتمسحت ${body.cancelled_jobs} خطوة`
          : 'اتلغت الدفعة',
      );
      await refresh({ quiet: true });
    } finally {
      setBatchBusy(false);
    }
  }

  async function loadJobGraph(day: number) {
    const res = await fetch(`/api/v2/admin/lessons/${day}/generation`);
    const body = (await res.json()) as GenerationProgress & { error?: string };
    if (!res.ok) {
      setError(body.error ?? `Job graph failed (${res.status})`);
      return;
    }
    setJobGraphDay(day);
    setJobGraph(body.jobs ?? []);
    setProgress(body);
  }

  async function pollGeneration(day: number, jobId: string) {
    pollAbort.current = false;
    setPollingDay(day);
    const deadline = Date.now() + 45 * 60 * 1000;
    try {
      while (!pollAbort.current && Date.now() < deadline) {
        const res = await fetch(
          `/api/v2/admin/lessons/${day}/generation?jobId=${encodeURIComponent(jobId)}`,
        );
        const body = (await res.json()) as GenerationProgress & { error?: string };
        if (!res.ok) {
          setError(body.error ?? `Poll failed (${res.status})`);
          return;
        }
        setProgress(body);
        setJobGraphDay(day);
        setJobGraph(body.jobs ?? []);
        const status = body.job?.status;
        if (status === 'done') {
          setMessage(
            `Day ${day} v${body.version} text ready${body.flagged ? ' (flagged)' : ''}${
              body.cost?.total_usd_estimate != null
                ? ` · ~$${body.cost.total_usd_estimate}`
                : ''
            }`,
          );
          await refresh();
          return;
        }
        if (status === 'failed') {
          setError(body.job?.error ?? `Generation failed for day ${day}`);
          await refresh();
          return;
        }
        if (status === 'stale') {
          setMessage(
            `Day ${day} v${body.version} has stale jobs (${body.stale_count ?? '?'}) — use Rerun stale`,
          );
          await refresh();
          return;
        }
        await refresh({ quiet: true });
        await new Promise((r) => setTimeout(r, 1500));
      }
      if (!pollAbort.current) {
        setError(`Timed out waiting for day ${day}.`);
      }
    } finally {
      setPollingDay(null);
    }
  }

  async function generate(day: number) {
    setBusyDay(day);
    setBusyKind('generate');
    setMessage(null);
    setError(null);
    setProgress(null);
    try {
      const res = await fetch(`/api/v2/admin/generate/lesson/${day}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const body = (await res.json()) as {
        error?: string;
        jobId?: string;
        version?: number;
        started?: boolean;
        message?: string;
      };
      if (!res.ok) {
        setError(body.error ?? `Generate failed (${res.status})`);
        return;
      }
      if (!body.jobId) {
        setError('Generate returned no jobId');
        return;
      }
      setMessage(`Day ${day} v${body.version} · DAG generating…`);
      await refresh({ quiet: true });
      // Unlock Rerun immediately; poll continues in background.
      void pollGeneration(day, body.jobId);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyDay(null);
      setBusyKind(null);
    }
  }

  async function generateQuestions(day: number) {
    setBusyDay(day);
    setBusyKind('questions');
    setMessage(null);
    setError(null);
    setProgress(null);
    try {
      const res = await fetch(`/api/v2/admin/generate/questions/${day}`, {
        method: 'POST',
      });
      const body = (await res.json()) as {
        error?: string;
        jobId?: string;
        version?: number;
        message?: string;
      };
      if (!res.ok) {
        setError(body.error ?? `Generate questions failed (${res.status})`);
        return;
      }
      if (!body.jobId) {
        setError('Generate questions returned no jobId');
        return;
      }
      setMessage(
        body.message ??
          `Day ${day} v${body.version} · questions regenerating…`,
      );
      void pollGeneration(day, body.jobId);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyDay(null);
      setBusyKind(null);
    }
  }

  async function generateStory(day: number) {
    setBusyDay(day);
    setBusyKind('story');
    setMessage(null);
    setError(null);
    setProgress(null);
    try {
      const res = await fetch(`/api/v2/admin/generate/story/${day}`, {
        method: 'POST',
      });
      const body = (await res.json()) as {
        error?: string;
        jobId?: string;
        version?: number;
        message?: string;
      };
      if (!res.ok) {
        setError(body.error ?? `Regenerate story failed (${res.status})`);
        return;
      }
      if (!body.jobId) {
        setError('Regenerate story returned no jobId');
        return;
      }
      setMessage(
        body.message ?? `Day ${day} v${body.version} · story regenerating…`,
      );
      void pollGeneration(day, body.jobId);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyDay(null);
      setBusyKind(null);
    }
  }

  async function pollImages(day: number) {
    pollAbort.current = false;
    setPollingDay(day);
    const deadline = Date.now() + 45 * 60 * 1000;
    try {
      while (!pollAbort.current && Date.now() < deadline) {
        const res = await fetch(`/api/v2/admin/images?day=${day}`);
        const body = (await res.json()) as {
          error?: string;
          queued?: number;
          generating?: number;
          ready?: number;
          blocked?: number;
          failed?: number;
          flagged?: number;
          missing?: number;
          sample_reason?: string | null;
        };
        if (!res.ok) {
          setError(body.error ?? `Image poll failed (${res.status})`);
          return;
        }
        const queued = body.queued ?? 0;
        const generating = body.generating ?? 0;
        if (queued + generating === 0) {
          const blocked = body.blocked ?? 0;
          const failed = body.failed ?? 0;
          const flagged = body.flagged ?? 0;
          const ready = body.ready ?? 0;
          const parts: string[] = [`Day ${day} images`];
          if (ready > 0) parts.push(`${ready} ready`);
          if (blocked > 0) parts.push(`${blocked} blocked`);
          if (failed > 0) parts.push(`${failed} failed`);
          if (flagged > 0) parts.push(`${flagged} flagged`);
          if (body.sample_reason) parts.push(`(${body.sample_reason})`);
          if (ready === 0 && blocked + failed + flagged === 0) {
            parts.push('none ready');
          }
          setMessage(parts.join(' · '));
          return;
        }
        setMessage(
          `Day ${day} images · ${queued} queued · ${generating} generating…`,
        );
        await new Promise((r) => setTimeout(r, 1500));
      }
      if (!pollAbort.current) {
        setError(`Timed out waiting for day ${day} images.`);
      }
    } finally {
      setPollingDay(null);
    }
  }

  async function generateImages(day: number) {
    setBusyDay(day);
    setBusyKind('images');
    setMessage(null);
    setError(null);
    try {
      const res = await fetch('/api/v2/admin/images/generate-missing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ day, force: true }),
      });
      const body = (await res.json()) as {
        error?: string;
        missing?: number;
        estimate_usd?: number;
        message?: string;
      };
      if (!res.ok) {
        setError(body.error ?? `Generate images failed (${res.status})`);
        return;
      }
      if ((body.missing ?? 0) === 0) {
        setMessage(body.message ?? `Day ${day} · no missing images`);
        return;
      }
      const est =
        body.estimate_usd != null ? ` (~$${body.estimate_usd.toFixed(2)})` : '';
      setMessage(
        `Day ${day} · generating ${body.missing} images${est}…`,
      );
      // Unlock the button; poll continues in background.
      setBusyDay(null);
      setBusyKind(null);
      await pollImages(day);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyDay(null);
      setBusyKind(null);
    }
  }

  async function warmAudio(day: number) {
    setBusyDay(day);
    setBusyKind('warm');
    setMessage(null);
    setError(null);
    try {
      const res = await fetch(`/api/v2/admin/lessons/${day}/warm-audio`, {
        method: 'POST',
      });
      const body = (await res.json()) as {
        error?: string;
        cached?: number;
        skipped?: number;
        failed?: number;
      };
      if (!res.ok) {
        setError(body.error ?? `Warm audio failed (${res.status})`);
        return;
      }
      setMessage(
        `Day ${day} audio · cached ${body.cached ?? 0} · skipped ${body.skipped ?? 0} · failed ${body.failed ?? 0}`,
      );
    } finally {
      setBusyDay(null);
      setBusyKind(null);
    }
  }

  async function setStatus(day: number, status: 'reviewed' | 'published' | 'draft') {
    setBusyDay(day);
    setBusyKind('status');
    setError(null);
    try {
      const res = await fetch(`/api/v2/admin/lessons/${day}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const body = (await res.json()) as {
        error?: string;
        conflicts?: string[];
        registry?: { written: number };
      };
      if (!res.ok) {
        setError(
          body.error ??
            (body.conflicts?.length
              ? `Registry conflicts: ${body.conflicts.join('; ')}`
              : 'Status update failed'),
        );
        return;
      }
      setMessage(
        `Day ${day} → ${status}${
          body.registry ? ` · registry +${body.registry.written}` : ''
        }`,
      );
      await refresh();
    } finally {
      setBusyDay(null);
      setBusyKind(null);
    }
  }

  async function rerunJob(jobId: string) {
    setBusyKind('rerun');
    setError(null);
    try {
      const res = await fetch(`/api/v2/admin/jobs/${jobId}/rerun`, {
        method: 'POST',
      });
      const body = (await res.json()) as {
        error?: string;
        job?: { day: number; id: string };
      };
      if (!res.ok) {
        setError(body.error ?? 'Rerun failed');
        return;
      }
      setMessage(`Reran job ${jobId}`);
      if (body.job?.day) {
        void pollGeneration(body.job.day, body.job.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyKind(null);
    }
  }

  async function rerunStale(day: number) {
    setBusyDay(day);
    setBusyKind('rerun');
    setError(null);
    try {
      const res = await fetch(`/api/v2/admin/lessons/${day}/rerun-stale`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const body = (await res.json()) as {
        error?: string;
        requeued?: number;
        version?: number;
      };
      if (!res.ok) {
        setError(body.error ?? 'Rerun stale failed');
        return;
      }
      setMessage(`Day ${day} requeued ${body.requeued ?? 0} stale jobs`);
      await loadJobGraph(day);
      if ((body.requeued ?? 0) > 0) {
        const gen = await fetch(`/api/v2/admin/lessons/${day}/generation`);
        const g = (await gen.json()) as GenerationProgress;
        const seed = g.jobs?.[0]?.id;
        if (seed) await pollGeneration(day, seed);
      }
    } finally {
      setBusyDay(null);
      setBusyKind(null);
    }
  }

  async function saveItemEdit(day: number, version: number) {
    if (!editItemId || !editValue) {
      setError('Pick an item and enter a value');
      return;
    }
    setBusyKind('item');
    setError(null);
    try {
      const res = await fetch(
        `/api/v2/admin/lessons/${day}/items/${encodeURIComponent(editItemId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            version,
            patch: { [editField]: editValue },
          }),
        },
      );
      const body = (await res.json()) as {
        error?: string;
        stale_job_ids?: string[];
      };
      if (!res.ok) {
        setError(body.error ?? 'Item edit failed');
        return;
      }
      setMessage(
        `Saved ${editItemId}.${editField} · stale jobs: ${(body.stale_job_ids ?? []).length}`,
      );
      setEditValue('');
      await openPreview(day);
      await loadJobGraph(day);
    } finally {
      setBusyKind(null);
    }
  }

  async function openPreview(day: number) {
    setError(null);
    const res = await fetch(`/api/v2/admin/lessons/${day}`);
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      setError(body.error ?? 'Preview failed');
      return;
    }
    setPreview((await res.json()) as PreviewPayload);
  }

  const anyBusy = busyDay != null || busyKind === 'rerun' || busyKind === 'item';

  return (
    <main className="flex flex-1 flex-col gap-5 overflow-y-auto pb-12">
      <header className="space-y-1">
        <h1 className="font-[family-name:var(--font-v2-display-ar)] text-3xl text-v2-ink">
          Lessons
        </h1>
        <p className="mt-1 text-sm text-v2-muted">
          Open a day for the full job graph / timeline
        </p>
        <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
          توليد مرتبط · وظائف · مراجعة · نشر — V2_ENABLED=true
        </p>
      </header>

      {mounted ? (
        <p
          className="rounded-v2-row border border-v2-rule bg-v2-card px-3 py-2 text-xs text-v2-ink-muted"
          dir="ltr"
        >
          Linked jobs: items → outline → pages ∥ questions ∥ micro ∥ daily_use →
          continuity → assemble. Images off by default. Warm audio separately.
        </p>
      ) : null}

      {pollingDay != null ? (
        <div className="space-y-2 rounded-v2-row border border-sky-200 bg-sky-50 px-3 py-3 text-sm text-sky-950">
          <div className="font-medium">Day {pollingDay} generating…</div>
          <div className="font-[family-name:var(--font-v2-ui)] text-xs" dir="ltr">
            {progress?.job?.status ?? '…'}
            {progress?.stale_count ? ` · stale ${progress.stale_count}` : ''}
            {(() => {
              const running = jobGraph.find((j) => j.status === 'running');
              if (running) {
                const cp = running.progress?.current_prompt;
                const label = `${running.kind}${running.page_id ? `:${running.page_id}` : ''}`;
                return ` · ${label}${cp?.label ? ` · prompt ${cp.label}` : ''}${
                  cp?.model ? ` (${cp.model})` : ''
                }`;
              }
              const queued = nextQueuedJob(jobGraph);
              if (queued) {
                return ` · waiting: next queued ${queued.kind}${
                  queued.page_id ? `:${queued.page_id}` : ''
                }`;
              }
              return null;
            })()}
          </div>
        </div>
      ) : null}
      {busyKind === 'warm' && busyDay != null ? (
        <p className="rounded-v2-row border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-950">
          Day {busyDay} warming audio…
        </p>
      ) : null}

      {error ? (
        <div className="rounded-v2-row border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <div className="font-medium">Error</div>
          <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words font-[family-name:var(--font-v2-ui)] text-xs leading-relaxed">
            {error}
          </pre>
          {overlapBatchId ? (
            <button
              type="button"
              disabled={batchBusy}
              className="mt-2 rounded-v2-chip border border-amber-400 bg-white px-2 py-1 text-xs disabled:opacity-40"
              onClick={() => void cancelActiveBatch(overlapBatchId)}
            >
              إلغي الدفعة المتعارضة
            </button>
          ) : null}
        </div>
      ) : null}
      {message ? (
        <p className="rounded-v2-row border border-v2-rule bg-v2-card px-3 py-2 text-sm text-v2-ink">
          {message}
        </p>
      ) : null}

      <section className="space-y-3 rounded-v2-row border border-v2-rule bg-v2-card px-3 py-3" dir="rtl">
        <h2 className="font-[family-name:var(--font-v2-arabic)] text-base font-semibold text-v2-ink">
          ولّد الأيام (دفعة)
        </h2>
        <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
          بتحذف الدرس القديم وتولّد من الأول · نصوص + صور · ترجع فوراً
        </p>
        {activeBatch ? (
          <div className="rounded-v2-row border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-950">
            <p className="font-[family-name:var(--font-v2-arabic)] font-semibold">
              ولّد الأيام {Math.min(...activeBatch.days)}–
              {Math.max(...activeBatch.days)} · {activeBatch.counts.done_days}{' '}
              خلصوا · {activeBatch.counts.running_days} شغالين ·{' '}
              {activeBatch.counts.problem_days} فيهم مشكلة ·{' '}
              {activeBatch.counts.waiting_days} مستني · $
              {activeBatch.cost_usd.toFixed(2)}
              {activeBatch.status === 'paused' ? ' · واقفة' : ''}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Link
                href={`/v2-admin/jobs?batch=${encodeURIComponent(activeBatch.id)}`}
                className="rounded-v2-chip border border-sky-300 bg-white px-2 py-1 text-xs"
              >
                افتح في الشغل
              </Link>
              {activeBatch.status === 'running' ? (
                <button
                  type="button"
                  disabled={batchBusy}
                  className="rounded-v2-chip border border-sky-300 bg-white px-2 py-1 text-xs disabled:opacity-40"
                  onClick={() => {
                    void (async () => {
                      setBatchBusy(true);
                      await fetch(
                        `/api/v2/admin/batches/${encodeURIComponent(activeBatch.id)}/pause`,
                        { method: 'POST' },
                      );
                      setMessage('اتوقفت الدفعة');
                      await refresh({ quiet: true });
                      setBatchBusy(false);
                    })();
                  }}
                >
                  وقف
                </button>
              ) : null}
              {activeBatch.status === 'paused' ? (
                <button
                  type="button"
                  disabled={batchBusy}
                  className="rounded-v2-chip bg-v2-action px-2 py-1 text-xs text-white disabled:opacity-40"
                  onClick={() => {
                    void (async () => {
                      setBatchBusy(true);
                      await fetch(
                        `/api/v2/admin/batches/${encodeURIComponent(activeBatch.id)}/resume`,
                        { method: 'POST' },
                      );
                      setMessage('كمّلنا من آخر خطوة');
                      await refresh({ quiet: true });
                      setBatchBusy(false);
                    })();
                  }}
                >
                  كمّل
                </button>
              ) : null}
              {activeBatch.status === 'running' ||
              activeBatch.status === 'paused' ? (
                <button
                  type="button"
                  disabled={batchBusy}
                  className="rounded-v2-chip border border-red-300 bg-white px-2 py-1 text-xs text-red-800 disabled:opacity-40"
                  onClick={() => void cancelActiveBatch(activeBatch.id)}
                >
                  إلغي
                </button>
              ) : null}
              {activeBatch.drain?.stale_queued ? (
                <button
                  type="button"
                  className="rounded-v2-chip bg-amber-600 px-2 py-1 text-xs text-white"
                  onClick={() => {
                    void fetch('/api/v2/admin/batches/drain', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        batch_id: activeBatch.id,
                        pool: 'all',
                      }),
                    });
                  }}
                >
                  كمّل دلوقتي
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-v2-ink-muted">
            from
            <input
              type="number"
              className="ml-1 w-16 rounded border border-v2-rule bg-v2-paper px-2 py-1 text-sm"
              value={prepareFrom}
              onChange={(e) => setPrepareFrom(Number(e.target.value))}
              disabled={batchBusy}
            />
          </label>
          <label className="text-xs text-v2-ink-muted">
            to
            <input
              type="number"
              className="ml-1 w-16 rounded border border-v2-rule bg-v2-paper px-2 py-1 text-sm"
              value={prepareTo}
              onChange={(e) => setPrepareTo(Number(e.target.value))}
              disabled={batchBusy}
            />
          </label>
          <button
            type="button"
            disabled={batchBusy}
            className="rounded-v2-chip bg-v2-action px-3 py-1.5 font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-white disabled:opacity-40"
            onClick={() => {
              void (async () => {
                setBatchBusy(true);
                setError(null);
                try {
                  const res = await fetch('/api/v2/admin/prepare/range', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      from: prepareFrom,
                      to: prepareTo,
                    }),
                  });
                  const body = (await res.json()) as {
                    error?: string;
                    run_id?: string;
                    batch_id?: string;
                    code?: string;
                    replaced_batch_ids?: string[];
                  };
                  if (!res.ok) {
                    setError(body.error ?? `prepare ${res.status}`);
                    if (body.batch_id) setPrepareRunId(body.batch_id);
                    if (
                      body.code === 'overlapping_batch' &&
                      body.batch_id
                    ) {
                      setOverlapBatchId(body.batch_id);
                    } else {
                      setOverlapBatchId(null);
                    }
                    return;
                  }
                  setOverlapBatchId(null);
                  setPrepareRunId(body.run_id ?? body.batch_id ?? null);
                  const replaced = body.replaced_batch_ids?.length
                    ? ` · اتعوّضت ${body.replaced_batch_ids.length} دفعة قديمة`
                    : '';
                  setMessage(
                    `بدأت الدفعة (${body.run_id ?? body.batch_id})${replaced}`,
                  );
                  await refresh({ quiet: true });
                } finally {
                  setBatchBusy(false);
                }
              })();
            }}
          >
            {batchBusy ? 'بيجهّز…' : 'جهّز'}
          </button>
        </div>
      </section>

      {loadingList ? (
        <p className="text-sm text-v2-ink-muted">Loading days…</p>
      ) : days.length === 0 && !error ? (
        <p className="rounded-v2-row border border-v2-rule bg-v2-card px-3 py-3 text-sm text-v2-ink-muted">
          No day specs found. Check content/v2/spec/pt-PT/
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {days.map((row) => {
            const rowBusy = busyDay === row.day;
            return (
              <li
                key={row.day}
                className="rounded-v2-row border border-v2-rule bg-v2-card px-3 py-3 text-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-[family-name:var(--font-v2-ui)] font-semibold">
                      <Link
                        href={`/v2-admin/lessons/${row.day}`}
                        className="underline-offset-2 hover:underline"
                      >
                        Day {row.day}
                      </Link>
                      {row.is_story ? (
                        <span className="ml-1 text-xs font-normal text-v2-ink-muted">
                          story
                        </span>
                      ) : null}
                    </div>
                    {row.title_tl ? (
                      <div className="truncate" dir="ltr">
                        {row.title_tl}
                        {row.title_ar ? (
                          <span className="ml-1 font-[family-name:var(--font-v2-arabic)] font-normal text-v2-ink-muted">
                            · {row.title_ar}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                    {row.situation_eg ? (
                      <div className="font-[family-name:var(--font-v2-arabic)] text-v2-ink-muted">
                        {row.situation_eg}
                      </div>
                    ) : null}
                  </div>
                  <div className="shrink-0 text-right text-xs text-v2-ink-muted">
                    <div>{row.status ?? '—'}</div>
                    {row.version != null ? <div>v{row.version}</div> : null}
                    {row.flagged ? (
                      <div className="text-amber-700">flagged</div>
                    ) : null}
                    {row.gen && row.gen.day_status !== 'idle' ? (
                      <div className="mt-0.5 text-[11px] text-sky-800">
                        {row.gen.day_status}
                        {row.gen.running_kind
                          ? ` · ${row.gen.running_kind}`
                          : ''}
                      </div>
                    ) : null}
                  </div>
                </div>
                {row.gen && dayHasActiveGen(row.gen) ? (
                  <div className="mt-2 space-y-1.5">
                    {row.gen.chips.length > 0 ? (
                      <div
                        className="flex flex-wrap gap-1 font-[family-name:var(--font-v2-ui)]"
                        dir="ltr"
                      >
                        {row.gen.chips.map((c, i) => {
                          const canRerun =
                            Boolean(c.job_id) &&
                            (c.status === 'failed' || c.status === 'blocked');
                          const className = `rounded px-1.5 py-0.5 text-[11px] ${CHIP_CLASS[c.status] ?? CHIP_CLASS.waiting}${canRerun ? ' cursor-pointer underline-offset-2 hover:underline' : ''}`;
                          const label = (
                            <>
                              {c.status === 'blocked' ? '🔒 ' : ''}
                              {c.status === 'paused' ? '⏸ ' : ''}
                              {c.kind}
                              {c.page_id ? `:${c.page_id}` : ''}
                            </>
                          );
                          if (canRerun && c.job_id) {
                            return (
                              <button
                                key={`${c.kind}-${c.page_id ?? ''}-${c.job_id}`}
                                type="button"
                                className={className}
                                title={`أعد ${c.kind}${c.page_id ? `:${c.page_id}` : ''}`}
                                onClick={() => void rerunJob(c.job_id!)}
                              >
                                {label}
                              </button>
                            );
                          }
                          return (
                            <span
                              key={`${c.kind}-${c.page_id ?? ''}-${c.job_id ?? i}`}
                              className={className}
                              title={`${c.kind}${c.page_id ? ` ${c.page_id}` : ''} · ${c.status}`}
                            >
                              {label}
                            </span>
                          );
                        })}
                        {row.gen.images_total != null &&
                        row.gen.images_total > 0 ? (
                          <span className="rounded border border-v2-rule bg-v2-paper px-1.5 py-0.5 text-[11px] text-v2-ink-muted">
                            img {row.gen.images_done ?? 0}/{row.gen.images_total}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                    <div className="flex flex-wrap gap-2" dir="rtl">
                      {row.gen.can_pause ||
                      ['running', 'waiting'].includes(row.gen.day_status) ? (
                        <button
                          type="button"
                          disabled={dayControlBusy === row.day}
                          onClick={() => void pauseDay(row.day)}
                          className="rounded-v2-chip border border-sky-300 bg-white px-2 py-0.5 text-xs text-sky-950 disabled:opacity-40"
                        >
                          {dayControlBusy === row.day ? '…' : 'وقف'}
                        </button>
                      ) : null}
                      {row.gen.can_resume ||
                      row.gen.day_status === 'paused' ||
                      row.gen.chips.some((c) => c.status === 'paused') ? (
                        <button
                          type="button"
                          disabled={dayControlBusy === row.day}
                          onClick={() => void resumeDay(row.day)}
                          className="rounded-v2-chip bg-v2-action px-2 py-0.5 text-xs text-white disabled:opacity-40"
                        >
                          {dayControlBusy === row.day ? '…' : 'كمّل'}
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2" dir="rtl">
                  <button
                    type="button"
                    disabled={!row.can_generate || anyBusy || batchBusy}
                    onClick={() => void generate(row.day)}
                    className="rounded-v2-chip bg-v2-primary px-2 py-1 text-xs text-white disabled:opacity-40"
                  >
                    {rowBusy && busyKind === 'generate' ? 'بيولّد…' : 'Generate'}
                  </button>
                  {row.status ? (
                    <button
                      type="button"
                      disabled={!row.can_generate || anyBusy || batchBusy}
                      onClick={() => void generate(row.day)}
                      className="rounded-v2-chip border border-v2-rule px-2 py-1 text-xs disabled:opacity-40"
                    >
                      {rowBusy && busyKind === 'generate'
                        ? 'بيولّد…'
                        : 'Regenerate'}
                    </button>
                  ) : null}
                  {dayHasFailedSteps(row.gen) ? (
                    <button
                      type="button"
                      disabled={anyBusy || dayControlBusy === row.day}
                      onClick={() => void retryFailedDay(row.day)}
                      className="rounded-v2-chip border border-amber-400 bg-amber-50 px-2 py-1 text-xs text-amber-950 disabled:opacity-40"
                    >
                      {dayControlBusy === row.day ? '…' : 'صلح الفاشل'}
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {jobGraphDay != null && jobGraph.length > 0 ? (
        <section className="space-y-3 rounded-v2-row border border-v2-rule bg-v2-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-[family-name:var(--font-v2-ui)] text-lg font-semibold">
              Job graph · day {jobGraphDay}
              {progress?.job?.status ? (
                <span className="ml-2 text-sm font-normal text-v2-ink-muted">
                  · {progress.job.status}
                </span>
              ) : null}
            </h2>
            <button
              type="button"
              onClick={() => {
                setJobGraphDay(null);
                setJobGraph([]);
              }}
              className="text-sm text-v2-ink-muted"
            >
              Close
            </button>
          </div>
          <ul className="space-y-1.5 text-xs" dir="ltr">
            {jobGraph.map((j) => {
              const t = j.progress?.tokens;
              const cp = j.progress?.current_prompt;
              return (
                <li
                  key={j.id}
                  className="flex flex-wrap items-center gap-2 rounded border border-v2-rule/60 px-2 py-1.5"
                >
                  <span className="w-4">{jobStatusMark(j.status)}</span>
                  <span className="min-w-[7rem] font-medium">
                    {j.kind}
                    {j.page_id ? `:${j.page_id}` : ''}
                  </span>
                  <span className="text-v2-ink-muted">{j.status}</span>
                  {cp?.label ? (
                    <span className="text-sky-800">
                      prompt {cp.label}
                      {cp.model ? ` · ${cp.model}` : ''}
                    </span>
                  ) : null}
                  {t ? (
                    <span className="text-v2-ink-muted">
                      tok {t.system ?? '—'}/{t.input ?? '—'}/{t.output ?? '—'}
                      {t.example_tokens != null ? ` ex=${t.example_tokens}` : ''}
                      {j.progress?.over_budget ? ' OVER' : ''}
                    </span>
                  ) : null}
                  {j.progress?.timing?.duration_ms != null ? (
                    <span className="text-v2-ink-muted">
                      {j.progress.timing.duration_ms}ms
                    </span>
                  ) : null}
                  {j.error ? (
                    <span className="w-full basis-full whitespace-pre-wrap break-words text-amber-900">
                      {j.error}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    disabled={anyBusy}
                    onClick={() => void rerunJob(j.id)}
                    className="ml-auto rounded border border-v2-rule px-1.5 py-0.5 disabled:opacity-40"
                  >
                    Rerun
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {preview ? (
        <section className="space-y-3 rounded-v2-row border border-v2-rule bg-v2-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-[family-name:var(--font-v2-ui)] text-lg font-semibold">
              Preview · day {preview.day} · v{preview.version} · {preview.status}
            </h2>
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="text-sm text-v2-ink-muted"
            >
              Close
            </button>
          </div>
          <p className="font-[family-name:var(--font-v2-arabic)] text-sm">
            {preview.lesson.lesson.situation?.eg}
          </p>
          <p className="text-xs text-v2-ink-muted">
            {preview.lesson.items.length} items · {preview.lesson.pages.length} pages
          </p>

          <div className="space-y-2 rounded border border-v2-rule/70 p-3" dir="ltr">
            <div className="text-xs font-medium text-v2-ink-muted">Edit item → stale dependents</div>
            <div className="flex flex-wrap gap-2 text-xs">
              <select
                value={editItemId}
                onChange={(e) => setEditItemId(e.target.value)}
                className="rounded border border-v2-rule bg-white px-2 py-1"
              >
                <option value="">item…</option>
                {preview.lesson.items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.id}
                  </option>
                ))}
              </select>
              <select
                value={editField}
                onChange={(e) => setEditField(e.target.value as 'tl' | 'ar')}
                className="rounded border border-v2-rule bg-white px-2 py-1"
              >
                <option value="ar">ar</option>
                <option value="tl">tl</option>
              </select>
              <input
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                placeholder="new value"
                className="min-w-[10rem] flex-1 rounded border border-v2-rule bg-white px-2 py-1"
              />
              <button
                type="button"
                disabled={anyBusy}
                onClick={() => void saveItemEdit(preview.day, preview.version)}
                className="rounded-v2-chip bg-v2-primary px-2 py-1 text-white disabled:opacity-40"
              >
                Save
              </button>
            </div>
          </div>

          <ul className="space-y-2">
            {preview.lesson.pages.map((p) => (
              <li
                key={p.id}
                className="rounded-v2-row border border-v2-rule/70 px-3 py-2 text-sm"
              >
                <div className="font-medium" dir="ltr">
                  {p.id} · {p.preset} · {p.mode}
                </div>
                <div className="text-xs text-v2-ink-muted">
                  {(p.blocks?.length ?? 0)} blocks
                </div>
              </li>
            ))}
          </ul>
          <details className="text-xs">
            <summary className="cursor-pointer text-v2-ink-muted">Raw JSON</summary>
            <pre
              className="mt-2 max-h-80 overflow-auto rounded bg-black/5 p-2"
              dir="ltr"
            >
              {JSON.stringify(preview.lesson, null, 2)}
            </pre>
          </details>
        </section>
      ) : null}
    </main>
  );
}
