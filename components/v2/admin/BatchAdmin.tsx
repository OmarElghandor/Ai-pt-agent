'use client';

import { useCallback, useEffect, useState } from 'react';
import { arDigits } from '@/components/v2/admin/adminShellContext';
import type { BatchSummary, BatchFailureItem } from '@/lib/v2/generation/batches/summary';

const CHIP_CLASS: Record<string, string> = {
  done: 'bg-emerald-100 text-emerald-900',
  running: 'bg-sky-100 text-sky-900',
  waiting: 'bg-v2-paper text-v2-ink-muted border border-v2-rule',
  failed: 'bg-red-100 text-red-900',
  blocked: 'bg-zinc-200 text-zinc-700',
  skipped: 'bg-amber-50 text-amber-900',
  cancelled: 'bg-zinc-100 text-zinc-500 line-through',
};

function secondsAgo(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const s = Math.max(0, Math.floor((Date.now() - t) / 1000));
  return arDigits(s);
}

export function BatchAdmin(props: {
  initialBatchId?: string | null;
  focusJobId?: string | null;
}) {
  const [batches, setBatches] = useState<
    Array<{ id: string; status: string; days: number[]; cost_usd: number }>
  >([]);
  const [batchId, setBatchId] = useState<string | null>(
    props.initialBatchId ?? null,
  );
  const [summary, setSummary] = useState<BatchSummary | null>(null);
  const [selected, setSelected] = useState<BatchFailureItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadList = useCallback(async () => {
    const res = await fetch('/api/v2/admin/batches');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      batches: Array<{
        id: string;
        status: string;
        days: number[];
        cost_usd: number;
      }>;
    };
    setBatches(data.batches);
    if (!batchId && data.batches[0]) setBatchId(data.batches[0].id);
  }, [batchId]);

  const loadSummary = useCallback(async (id: string) => {
    const res = await fetch(`/api/v2/admin/batches/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as BatchSummary;
    setSummary(data);
    if (props.focusJobId) {
      const f = data.failures.find((x) => x.job_id === props.focusJobId);
      if (f) setSelected(f);
    }
  }, [props.focusJobId]);

  const kickDrain = useCallback(async () => {
    await fetch('/api/v2/admin/batches/drain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ batch_id: batchId, pool: 'all' }),
    });
  }, [batchId]);

  useEffect(() => {
    void loadList().catch((e) =>
      setError(e instanceof Error ? e.message : String(e)),
    );
  }, [loadList]);

  useEffect(() => {
    if (!batchId) return;
    let cancelled = false;
    const tick = async () => {
      try {
        await loadSummary(batchId);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    };
    void tick();
    const pollMs =
      summary?.status === 'running' || summary?.status === 'paused' ? 2000 : 15000;
    const t = setInterval(() => void tick(), pollMs);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batchId, loadSummary, summary?.status]);

  // Kick drain every 30s if heartbeat dead while work remains
  useEffect(() => {
    if (!batchId || !summary || summary.status !== 'running') return;
    const t = setInterval(() => {
      const alive = summary.drain.text_alive || summary.drain.images_alive;
      const hasWork =
        summary.counts.running_days > 0 ||
        summary.counts.waiting_days > 0 ||
        summary.failures.some((f) => f.status === 'blocked');
      if (!alive && hasWork) void kickDrain();
    }, 30_000);
    return () => clearInterval(t);
  }, [batchId, summary, kickDrain]);

  async function action(
    path: string,
    opts?: { method?: string; body?: unknown },
  ) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(path, {
        method: opts?.method ?? 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: opts?.body != null ? JSON.stringify(opts.body) : undefined,
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(b.error ?? `HTTP ${res.status}`);
      }
      if (batchId) await loadSummary(batchId);
      await loadList();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const topLine = summary
    ? `ولّد الأيام ${arDigits(Math.min(...summary.days))}–${arDigits(Math.max(...summary.days))} · ${arDigits(summary.counts.done_days)} خلصوا · ${arDigits(summary.counts.running_days)} شغالين · ${arDigits(summary.counts.problem_days)} فيهم مشكلة · ${arDigits(summary.counts.waiting_days)} مستني · $${summary.cost_usd.toFixed(2)}`
    : null;

  const lastDrainSec =
    secondsAgo(summary?.drain.text_at) ??
    secondsAgo(summary?.drain.images_at);

  return (
    <div className="space-y-4" dir="rtl">
      {error ? (
        <p className="text-sm text-v2-attention">{error}</p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {batches.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => setBatchId(b.id)}
            className={`rounded-v2-chip border px-3 py-1 text-sm ${
              batchId === b.id
                ? 'border-v2-action bg-v2-action/10 text-v2-action'
                : 'border-v2-rule bg-v2-card text-v2-ink'
            }`}
          >
            {b.id} · {b.status}
          </button>
        ))}
      </div>

      {!summary ? (
        <p className="text-sm text-v2-ink-muted">
          {batches.length ? 'بيحمّل…' : 'مفيش دفعات لسه.'}
        </p>
      ) : (
        <>
          <div className="rounded-v2-row border border-v2-rule bg-v2-card px-3 py-3">
            <p className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold">
              {topLine}
            </p>
            {summary.capped ? (
              <p className="mt-1 text-sm text-v2-attention">
                وقف عند الحد{summary.cap_message ? ` · ${summary.cap_message}` : ''}
              </p>
            ) : null}
            <p className="mt-1 text-xs text-v2-ink-muted">
              آخر تشغيل
              {lastDrainSec != null ? ` من ${lastDrainSec} ث` : ' · لسه مفيش'}
              {summary.drain.text_alive || summary.drain.images_alive
                ? ' · drain شغال'
                : ''}
            </p>
            {summary.drain.stale_queued ? (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded border border-amber-300 bg-amber-50 px-2 py-2 text-sm text-amber-950">
                <span>مفيش drain من ١٠ دقايق والشغل واقف</span>
                <button
                  type="button"
                  disabled={busy}
                  className="rounded-v2-chip bg-v2-action px-3 py-1 text-white"
                  onClick={() => void kickDrain()}
                >
                  كمّل دلوقتي
                </button>
              </div>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || summary.status !== 'running'}
                className="rounded-v2-chip border border-v2-rule px-3 py-1 text-sm"
                onClick={() =>
                  void action(
                    `/api/v2/admin/batches/${encodeURIComponent(summary.id)}/pause`,
                  )
                }
              >
                وقف
              </button>
              <button
                type="button"
                disabled={busy || summary.status !== 'paused'}
                className="rounded-v2-chip border border-v2-rule px-3 py-1 text-sm"
                onClick={() =>
                  void action(
                    `/api/v2/admin/batches/${encodeURIComponent(summary.id)}/resume`,
                  )
                }
              >
                كمّل
              </button>
              <button
                type="button"
                disabled={busy}
                className="rounded-v2-chip border border-v2-rule px-3 py-1 text-sm"
                onClick={() =>
                  void action(
                    `/api/v2/admin/batches/${encodeURIComponent(summary.id)}/cancel`,
                  )
                }
              >
                إلغي
              </button>
              <button
                type="button"
                disabled={busy}
                className="rounded-v2-chip bg-v2-action px-3 py-1 text-sm text-white"
                onClick={() =>
                  void action(
                    `/api/v2/admin/batches/${encodeURIComponent(summary.id)}/retry-failed`,
                  )
                }
              >
                اعد الفاشل بس
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {summary.days_rows.map((row) => (
              <div
                key={row.day}
                className="rounded-v2-row border border-v2-rule bg-v2-paper px-3 py-2"
              >
                <div className="mb-1 flex flex-wrap items-center gap-2 text-sm">
                  <strong>يوم {arDigits(row.day)}</strong>
                  <span className="text-xs text-v2-ink-muted">
                    {row.day_status}
                  </span>
                  {summary.include_images ? (
                    <span className="text-xs text-v2-ink-muted">
                      صور {arDigits(row.images_done)}/{arDigits(row.images_total)}
                    </span>
                  ) : null}
                </div>
                {row.lint_errors?.length ? (
                  <ul className="mb-1 list-disc pr-4 text-xs text-v2-attention">
                    {row.lint_errors.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                ) : null}
                <div className="flex flex-wrap gap-1">
                  {row.chips.map((c, i) => (
                    <button
                      key={`${c.kind}-${c.job_id ?? i}`}
                      type="button"
                      className={`rounded px-1.5 py-0.5 text-[11px] ${CHIP_CLASS[c.status] ?? CHIP_CLASS.waiting}`}
                      onClick={() => {
                        if (!c.job_id) return;
                        const f = summary.failures.find(
                          (x) => x.job_id === c.job_id,
                        );
                        if (f) setSelected(f);
                      }}
                      title={c.status}
                    >
                      {c.status === 'blocked' ? '🔒 ' : ''}
                      {c.kind}
                      {c.page_id ? `:${c.page_id}` : ''}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {summary.failures.length ? (
            <section>
              <h2 className="font-[family-name:var(--font-v2-display-ar)] text-lg">
                محتاج منك
              </h2>
              <ul className="mt-2 space-y-2">
                {summary.failures.map((f) => (
                  <li
                    key={f.job_id}
                    className="rounded-v2-row border border-v2-rule bg-v2-card px-3 py-2 text-sm"
                  >
                    <button
                      type="button"
                      className="text-right"
                      onClick={() => setSelected(f)}
                    >
                      يوم {arDigits(f.day)} · {f.kind} · {f.message_eg}
                    </button>
                    <div className="mt-1 flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        className="rounded-v2-chip bg-v2-action px-2 py-0.5 text-xs text-white"
                        onClick={() =>
                          void action(
                            `/api/v2/admin/jobs/${encodeURIComponent(f.job_id)}/rerun`,
                          )
                        }
                      >
                        شغّل تاني
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}

      {selected ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="max-h-[85vh] w-full max-w-lg overflow-auto rounded-v2-row border border-v2-rule bg-v2-card p-4 shadow-lg">
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-[family-name:var(--font-v2-display-ar)] text-lg">
                {selected.kind}
                {selected.page_id ? ` · ${selected.page_id}` : ''}
              </h3>
              <button
                type="button"
                className="text-sm text-v2-ink-muted"
                onClick={() => setSelected(null)}
              >
                قفل
              </button>
            </div>
            <p className="mt-2 text-sm">{selected.message_eg}</p>
            <p className="mt-1 text-xs text-v2-ink-muted">
              {selected.code ?? '—'} · محاولة {arDigits(selected.attempt ?? 1)}
              {selected.at
                ? ` · ${new Date(selected.at).toLocaleString('ar-EG')}`
                : ''}
            </p>
            {selected.blocked_by ? (
              <p className="mt-2 text-sm">
                مستني «{selected.blocked_by_kind ?? 'خطوة'}» اللي فشلت
                <button
                  type="button"
                  className="mr-2 text-v2-action underline"
                  onClick={() => {
                    const f = summary?.failures.find(
                      (x) => x.job_id === selected.blocked_by,
                    );
                    if (f) setSelected(f);
                  }}
                >
                  افتحها
                </button>
              </p>
            ) : null}
            {selected.detail ? (
              <details className="mt-3 text-xs">
                <summary>التفاصيل</summary>
                <pre className="mt-1 whitespace-pre-wrap break-all rounded bg-v2-paper p-2">
                  {selected.detail}
                </pre>
              </details>
            ) : null}
            {selected.raw_output != null ? (
              <details className="mt-2 text-xs">
                <summary>خرج الموديل</summary>
                <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-v2-paper p-2">
                  {typeof selected.raw_output === 'string'
                    ? selected.raw_output
                    : JSON.stringify(selected.raw_output, null, 2)}
                </pre>
              </details>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                className="rounded-v2-chip bg-v2-action px-3 py-1.5 text-sm text-white"
                onClick={() =>
                  void action(
                    `/api/v2/admin/jobs/${encodeURIComponent(selected.job_id)}/rerun`,
                  ).then(() => setSelected(null))
                }
              >
                شغّل الخطوة دي تاني
              </button>
              {selected.soft_skippable ? (
                <button
                  type="button"
                  disabled={busy}
                  className="rounded-v2-chip border border-v2-rule px-3 py-1.5 text-sm"
                  onClick={() =>
                    void action(
                      `/api/v2/admin/jobs/${encodeURIComponent(selected.job_id)}/skip`,
                    ).then(() => setSelected(null))
                  }
                >
                  كمّل من غيرها
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
