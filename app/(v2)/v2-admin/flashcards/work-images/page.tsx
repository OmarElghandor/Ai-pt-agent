'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

type GridCell = {
  item_id: string;
  concept_en: string;
  slot: 1 | 2;
  key: string;
  tl: string;
  status: string;
  url: string | null;
};

type StatusPayload = {
  deck_id: string;
  title_tl: string;
  title_ar: string;
  quality: string;
  model: string;
  counts: {
    missing: number;
    ready: number;
    failed: number;
    flagged: number;
    blocked?: number;
    no_image_phrases: number;
    n1: number;
    n2: number;
  };
  top_reasons?: Array<{ status: string; reason: string; n: number }>;
  estimate_usd: number;
  job_active: boolean;
  queued_left: number;
  running_left?: number;
  paused_left: number;
  drain_step_max: number;
  daily_cap_left: number;
  within_cap: number;
  over_cap: number;
  n_generate: number;
  grid: GridCell[];
  job_total_usd: number;
};

type DrainStepPayload = {
  processed: number;
  ready: number;
  failed: number;
  left: number;
  done: boolean;
  keys: string[];
};

function statusChip(status: string): string {
  if (status === 'ready') return 'جاهزة';
  if (status === 'failed') return 'فاشلة';
  if (status === 'flagged') return 'مراجعة';
  if (status === 'generating' || status === 'queued') return 'بتتولّد';
  if (status === 'paused') return 'موقوفة';
  return 'ناقصة';
}

const DRAIN_INTERVAL_MS = 3500;

export default function WorkDeckImagesAdminPage() {
  const [data, setData] = useState<StatusPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  /** Override ready images when enqueueing (replace on successful generate). */
  const [forceReady, setForceReady] = useState(false);
  /** Page-driven drain: true after enqueue until queue empty (or paused). */
  const [draining, setDraining] = useState(false);
  const [paused, setPaused] = useState(false);
  const [stepStats, setStepStats] = useState<DrainStepPayload | null>(null);
  const drainingRef = useRef(false);
  const pausedRef = useRef(false);
  const forceReadyRef = useRef(false);
  const inFlightDrain = useRef(false);

  useEffect(() => {
    drainingRef.current = draining;
  }, [draining]);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  useEffect(() => {
    forceReadyRef.current = forceReady;
  }, [forceReady]);

  const load = useCallback(async () => {
    setError(null);
    const forceQ = forceReadyRef.current ? '&force=1' : '';
    const res = await fetch(
      `/api/v2/admin/work-deck/images?mode=first${forceQ}`,
    );
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? `HTTP ${res.status}`);
      return null;
    }
    const json = (await res.json()) as StatusPayload;
    setData(json);
    if (json.queued_left > 0 && !pausedRef.current) {
      setDraining(true);
    } else if (json.queued_left === 0 && json.paused_left === 0) {
      setDraining(false);
    }
    return json;
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void load();
  }, [forceReady, load]);

  async function reimportDeck() {
    const ok = window.confirm(
      'أعد استيراد الشغل؟\nهيتكتب فوق المحتوى من JSON.\nالصور الجاهزة مش هتتمسح — ولّد بـ «بدّل الجاهزة» لو عايز صور جديدة.',
    );
    if (!ok) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/v2/admin/work-deck/import', {
        method: 'POST',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(json.error ?? `HTTP ${res.status}`);
        return;
      }
      setMessage(
        `اتستورد: ${json.item_count} عنصر · ${json.sentence_count} جملة · pool +${json.pool_created}/~${json.pool_updated} · diff +${json.diff?.added}/-${json.diff?.removed}/~${json.diff?.changed}`,
      );
      await load();
    } finally {
      setBusy(false);
    }
  }

  const runDrainStep = useCallback(async () => {
    if (!data?.deck_id || inFlightDrain.current) return;
    if (!drainingRef.current || pausedRef.current) return;
    inFlightDrain.current = true;
    try {
      const res = await fetch('/api/v2/admin/work-deck/images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'drain_step',
          deck_id: data.deck_id,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as DrainStepPayload & {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setMessage(json.error ?? `drain HTTP ${res.status}`);
        return;
      }
      setStepStats(json);
      setMessage(
        `خطوة: ${json.processed} · جاهز +${json.ready} · فاشل +${json.failed} · باقي ${json.left}`,
      );
      await load();
      if (json.done || json.left === 0) {
        setDraining(false);
      }
    } finally {
      inFlightDrain.current = false;
    }
  }, [data?.deck_id, load]);

  useEffect(() => {
    if (!draining || paused) return;
    void runDrainStep();
    const t = setInterval(() => {
      void runDrainStep();
    }, DRAIN_INTERVAL_MS);
    return () => clearInterval(t);
  }, [draining, paused, runDrainStep]);

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/v2/admin/work-deck/images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 409 && json.reason === 'needs_confirm_over_cap') {
        const ok = window.confirm(
          `وقف عند الحد اليومي.\nناقص ${json.plan?.to_generate?.length ?? '?'} · الحد المتبقي ${json.plan?.daily_cap_left ?? 0}.\nكمّل دلوقتي؟`,
        );
        if (ok) {
          await post({ ...body, confirm_over_cap: true });
          return;
        }
        setMessage('اتلغى — هيكمّل بكرة أو بعد التأكيد.');
        return;
      }
      if (!res.ok) {
        setMessage(json.reason ?? json.error ?? `HTTP ${res.status}`);
        return;
      }
      setMessage(json.message ?? 'تم');
      if (body.action === 'enqueue' || body.action === 'retry_failed') {
        if (json.started || (json.enqueued ?? 0) > 0) {
          setPaused(false);
          setDraining(true);
        }
      }
      if (body.action === 'pause') {
        setPaused(true);
        setDraining(false);
      }
      if (body.action === 'resume') {
        setPaused(false);
        setDraining(true);
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  function confirmEnqueue(mode: 'first' | 'second', n: number, estimate: number) {
    if (n <= 0) {
      setMessage(
        forceReady
          ? 'مفيش مفاتيح تتولّد للزر ده.'
          : 'مفيش صور ناقصة للزر ده.',
      );
      return;
    }
    const label =
      mode === 'first' ? 'صور الجملة الأولى' : 'صور الجملة التانية';
    const forceLine = forceReady
      ? '\nهيبدّل الصور الجاهزة بعد ما الصورة الجديدة تخلص.'
      : '';
    const ok = window.confirm(
      `ولّد ${label}؟\nعدد ${n} · تقدير ~$${estimate.toFixed(2)}\nجودة medium · ${data?.model ?? ''}\nالصفحة هتولّد ≤${data?.drain_step_max ?? 2} صورة في كل خطوة.${forceLine}`,
    );
    if (!ok) return;
    void post({ action: 'enqueue', mode, force: forceReady });
  }

  const c = data?.counts;
  const done =
    data?.grid.filter((g) => g.status === 'ready').length ?? 0;
  const failed =
    data?.grid.filter((g) => g.status === 'failed').length ?? 0;
  const left = data?.queued_left ?? 0;

  return (
    <div className="mx-auto max-w-5xl px-3 pb-16" dir="rtl">
      <div className="mb-4 flex flex-wrap items-baseline gap-3">
        <Link
          href="/v2-admin/flashcards?tab=official"
          className="text-sm text-v2-action"
        >
          ← الكروت
        </Link>
        <h1 className="font-[family-name:var(--font-v2-display-ar)] text-2xl">
          صور كروت الشغل
        </h1>
      </div>

      {error ? (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {error === 'not_found'
            ? 'الديكة لسه مش مستوردة — شغّل import الشغل الأول.'
            : error}
        </p>
      ) : null}

      {data ? (
        <>
          <p className="text-sm text-v2-ink-muted">
            {data.title_ar} · {data.title_tl} · {data.quality} · {data.model}
          </p>

          <p className="mt-3 text-base">
            محتاجة صورة {c?.missing ?? 0} · جاهزة {c?.ready ?? 0} · فاشلة{' '}
            {c?.failed ?? 0} · blocked {c?.blocked ?? 0} · محتاجة مراجعة{' '}
            {c?.flagged ?? 0} · مالهاش صورة (عبارات) {c?.no_image_phrases ?? 0}
          </p>
          {data.top_reasons && data.top_reasons.length > 0 ? (
            <p className="mt-1 text-sm text-amber-900">
              أسباب:{' '}
              {data.top_reasons
                .map((r) => `${r.status}:${r.reason}×${r.n}`)
                .join(' · ')}
            </p>
          ) : null}
          <p className="mt-1 text-sm text-v2-ink-muted">
            تقدير الناقص (الجملة ١): ~$
            {data.estimate_usd.toFixed(2)} · الحد اليومي المتبقي:{' '}
            {data.daily_cap_left}
            {draining && !paused ? ' · الصفحة بتصرّف الشغل دلوقتي' : ''}
            {paused ? ' · موقوف' : ''}
            {(data.queued_left ?? 0) + (data.running_left ?? 0) > 0
              ? ` · شغل متبقي ${data.queued_left + (data.running_left ?? 0)} (queued ${data.queued_left} · running ${data.running_left ?? 0})`
              : ''}
            {data.job_total_usd > 0
              ? ` · تكلفة الشغل المنتهي: $${Number(data.job_total_usd).toFixed(2)}`
              : ''}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy || draining}
              className="rounded-md border border-v2-ink/20 px-3 py-2 text-sm disabled:opacity-50"
              onClick={() => void reimportDeck()}
            >
              أعد استيراد الشغل
            </button>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={forceReady}
                disabled={busy || draining}
                onChange={(e) => setForceReady(e.target.checked)}
              />
              بدّل الصور الجاهزة
            </label>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || draining}
              className="rounded-md bg-v2-action px-3 py-2 text-sm text-white disabled:opacity-50"
              onClick={() =>
                confirmEnqueue('first', c?.n1 ?? 0, data.estimate_usd)
              }
            >
              {forceReady ? 'ولّد وبدّل الجملة الأولى' : 'ولّد صور الجملة الأولى'}{' '}
              ({c?.n1 ?? 0})
            </button>
            <button
              type="button"
              disabled={busy || draining}
              className="rounded-md border border-v2-ink/20 px-3 py-2 text-sm disabled:opacity-50"
              onClick={() => {
                const n2 = c?.n2 ?? 0;
                const per =
                  n2 > 0 && data.estimate_usd > 0 && (c?.n1 ?? 0) > 0
                    ? data.estimate_usd / (c?.n1 ?? 1)
                    : data.estimate_usd / Math.max(1, c?.n1 || n2 || 1);
                confirmEnqueue('second', n2, per * n2);
              }}
            >
              {forceReady
                ? 'ولّد وبدّل الجملة التانية'
                : 'ولّد صور الجملة التانية'}{' '}
              ({c?.n2 ?? 0})
            </button>
            <button
              type="button"
              disabled={busy || draining || (c?.failed ?? 0) === 0}
              className="rounded-md border border-v2-ink/20 px-3 py-2 text-sm disabled:opacity-50"
              onClick={() => {
                const ok = window.confirm(
                  `جرّب الفاشلة تاني؟\nفاشلة + generating أقدم من ٥ دقايق.\nعدد تقريبي ${c?.failed ?? 0}+`,
                );
                if (!ok) return;
                void post({ action: 'retry_failed' });
              }}
            >
              جرّب الفاشلة تاني ({c?.failed ?? 0})
            </button>
            {draining || paused || (data.paused_left ?? 0) > 0 || left > 0 ? (
              <>
                <button
                  type="button"
                  disabled={busy || paused}
                  className="rounded-md border border-v2-ink/20 px-3 py-2 text-sm disabled:opacity-50"
                  onClick={() =>
                    void post({ action: 'pause', deck_id: data.deck_id })
                  }
                >
                  وقّف
                </button>
                <button
                  type="button"
                  disabled={busy || (!paused && left > 0 && draining)}
                  className="rounded-md border border-v2-ink/20 px-3 py-2 text-sm disabled:opacity-50"
                  onClick={() =>
                    void post({ action: 'resume', deck_id: data.deck_id })
                  }
                >
                  كمّل
                </button>
              </>
            ) : null}
          </div>

          {draining || stepStats || left > 0 ? (
            <p className="mt-3 text-sm">
              تقدّم الشبكة: جاهز {done} · فاشل {failed} · طابور {left}
              {stepStats
                ? ` · آخر خطوة عالجت ${stepStats.processed}/${data.drain_step_max}`
                : ''}
            </p>
          ) : null}

          {message ? (
            <p className="mt-2 text-sm text-v2-ink-muted">{message}</p>
          ) : null}

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {data.grid.map((cell) => (
              <a
                key={cell.key}
                href={`/v2-admin/images?key=${encodeURIComponent(cell.key)}`}
                className="block overflow-hidden rounded-md border border-v2-ink/10 bg-white"
              >
                <div className="aspect-square bg-v2-surface-muted">
                  {cell.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={cell.url}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-v2-ink-muted">
                      {statusChip(cell.status)}
                    </div>
                  )}
                </div>
                <div className="space-y-0.5 p-2 text-xs" dir="ltr">
                  <p className="line-clamp-2 text-start">{cell.tl}</p>
                  <p className="text-v2-ink-muted">
                    .{cell.slot} · {statusChip(cell.status)}
                  </p>
                </div>
              </a>
            ))}
          </div>
        </>
      ) : !error ? (
        <p className="text-sm text-v2-ink-muted">بتحميل…</p>
      ) : null}
    </div>
  );
}
