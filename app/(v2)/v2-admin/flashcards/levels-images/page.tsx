'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cloudinaryDisplayUrl } from '@/lib/v2/images/cloudinaryUrl';

const LIBRARY_PREVIEW_LIMIT = 40;

type BatchLevel = 'A1' | 'A2' | 'B1' | 'work';

type LevelBatch = {
  level: BatchLevel;
  status: 'running' | 'paused' | 'done' | null;
  total: number;
  done: number;
  failed: number;
  cost_usd: number;
  n_missing: number;
  n_total?: number;
  estimate_usd: number;
  estimate_minutes: number;
  force_estimate_usd?: number;
  force_estimate_minutes?: number;
  progress_line: string | null;
  busy: boolean;
  busy_message_eg: string | null;
  failed_keys: string[];
  jobs_left?: number;
  draining_until?: string | null;
  pending_enqueue?: boolean;
  force?: boolean;
  started_at?: string | null;
  stalled?: boolean;
  stalled_message_eg?: string | null;
};

/** Page backup (22 §9): kick when lock stale, jobs left, or abandoned enqueue. */
const STALE_LOCK_MS = 2 * 60 * 1000;
const PENDING_ENQUEUE_MAX_MS = 5 * 60 * 1000;

function shouldKickContinue(b: LevelBatch, nowMs = Date.now()): boolean {
  if (b.status !== 'running') return false;
  const jobsLeft = b.jobs_left ?? 0;
  const done = b.done ?? 0;
  const failed = b.failed ?? 0;
  const total = b.total ?? 0;
  if (b.stalled) return true;
  if (b.pending_enqueue) {
    const started = b.started_at ? Date.parse(b.started_at) : NaN;
    if (
      !Number.isFinite(started) ||
      nowMs - started >= PENDING_ENQUEUE_MAX_MS
    ) {
      return true;
    }
  }
  const lockStale = (() => {
    if (b.draining_until == null) return true;
    const t = Date.parse(b.draining_until);
    if (!Number.isFinite(t)) return true;
    return nowMs - t >= STALE_LOCK_MS;
  })();
  if (!lockStale) return false;
  if (jobsLeft > 0) return true;
  // Orphaned: enqueue never created jobs — continue re-enqueues then drains.
  return total > 0 && done + failed < total;
}

type StatusPayload = {
  scope: string;
  n_missing: number;
  ready: number;
  reused?: number;
  keys: string[];
  decks?: Array<{ key: string; title_tl: string; level?: string | null }>;
  estimate_usd?: number;
  estimate_minutes?: number;
  batch?: LevelBatch | null;
};

const PICKER_SCOPES = ['A1', 'A2', 'B1', 'work', 'all_missing'] as const;
const LEVELS = ['A1', 'A2', 'B1'] as const;
/** Status refresh while a batch runs — once a minute, not every few seconds. */
const POLL_MS = 60_000;

function batchLabel(level: BatchLevel): string {
  return level === 'work' ? 'الشغل' : level;
}

async function readJsonBody<T extends Record<string, unknown>>(
  res: Response,
): Promise<T> {
  const text = await res.text();
  if (!text.trim()) {
    throw new Error(
      res.ok
        ? 'الرد فاضي من السيرفر — جرّب تاني'
        : `HTTP ${res.status} · الرد فاضي`,
    );
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(
      res.ok
        ? 'الرد مش JSON صالح'
        : `HTTP ${res.status} · الرد مش JSON`,
    );
  }
}

export default function LevelsImagesAdminPage() {
  const [scope, setScope] = useState<string>('A1');
  const [data, setData] = useState<StatusPayload | null>(null);
  const [batches, setBatches] = useState<LevelBatch[]>([]);
  const [library, setLibrary] = useState<
    Array<{
      key: string;
      concept: string;
      status: string;
      url: string | null;
      qa_note?: unknown;
      used_in: Array<{ deck: string; level: string | null }>;
    }>
  >([]);
  const [libraryTotal, setLibraryTotal] = useState(0);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [reviewCount, setReviewCount] = useState(0);
  const [reviewOnly, setReviewOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const batchesInflight = useRef(false);

  const kickStaleContinues = useCallback(async (levels: LevelBatch[]) => {
    for (const b of levels) {
      if (!shouldKickContinue(b)) continue;
      try {
        await fetch('/api/v2/admin/levels/images/continue', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ level: b.level }),
        });
      } catch {
        // best-effort backup
      }
    }
  }, []);

  const loadBatches = useCallback(async () => {
    if (batchesInflight.current) return;
    batchesInflight.current = true;
    try {
      const res = await fetch('/api/v2/admin/levels/images?view=batches');
      if (!res.ok) return;
      try {
        const body = await readJsonBody<{ levels?: LevelBatch[] }>(res);
        const levels = body.levels ?? [];
        setBatches(levels);
        void kickStaleContinues(levels);
      } catch {
        // best-effort
      }
    } finally {
      batchesInflight.current = false;
    }
  }, [kickStaleContinues]);

  const load = useCallback(async (s: string) => {
    setError(null);
    const res = await fetch(
      `/api/v2/admin/levels/images?scope=${encodeURIComponent(s)}`,
    );
    if (!res.ok) {
      const body = await readJsonBody<{ error?: string }>(res).catch(
        (): { error?: string } => ({}),
      );
      throw new Error(
        typeof body.error === 'string' ? body.error : `HTTP ${res.status}`,
      );
    }
    const json = await readJsonBody<StatusPayload & Record<string, unknown>>(
      res,
    );
    setData(json);
    return json;
  }, []);

  const loadLibrary = useCallback(
    async (opts?: { review?: boolean }) => {
      const review = opts?.review ?? reviewOnly;
      const level =
        scope === 'A1' ||
        scope === 'A2' ||
        scope === 'B1' ||
        scope === 'work'
          ? scope
          : undefined;
      const qs = new URLSearchParams({
        view: 'library',
        limit: String(LIBRARY_PREVIEW_LIMIT),
      });
      if (level) qs.set('level', level);
      if (review) qs.set('review', '1');
      const res = await fetch(`/api/v2/admin/levels/images?${qs}`);
      if (!res.ok) return;
      try {
        const body = await readJsonBody<{
          grid?: typeof library;
          review_count?: number;
          total?: number;
        }>(res);
        setLibrary(body.grid ?? []);
        if (typeof body.total === 'number') setLibraryTotal(body.total);
        if (typeof body.review_count === 'number') {
          setReviewCount(body.review_count);
        }
      } catch {
        // best-effort
      }
    },
    [scope, reviewOnly],
  );

  async function addToFailures(key: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/v2/admin/levels/images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add_to_failures', key }),
      });
      const body = await readJsonBody<{
        message_eg?: string;
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setMessage(body.message_eg ?? 'اتضافت للفاشلة');
      if (libraryOpen) await loadLibrary();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'failed');
    } finally {
      setBusy(false);
    }
  }

  async function onPick(s: string) {
    setScope(s);
    setBusy(true);
    try {
      await load(s);
      await loadBatches();
      // Don't auto-fetch image thumbnails — only when الشبكة is opened.
      if (libraryOpen) await loadLibrary();
      else {
        setLibrary([]);
        setLibraryTotal(0);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'failed');
    } finally {
      setBusy(false);
    }
  }

  async function openLibrary(opts?: { review?: boolean }) {
    const review = Boolean(opts?.review);
    setLibraryOpen(true);
    setReviewOnly(review);
    setBusy(true);
    try {
      await loadLibrary({ review });
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void onPick('A1');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial load once
  }, []);

  const anyRunning = batches.some(
    (b) => b.busy || b.status === 'running',
  );

  // Once a minute while a batch runs — batches only (no scope/library flood).
  // In-flight guard on loadBatches skips overlapping ticks.
  useEffect(() => {
    if (!anyRunning) return;
    const id = window.setInterval(() => {
      void loadBatches();
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [anyRunning, loadBatches]);

  async function refreshStatus() {
    setBusy(true);
    setError(null);
    try {
      await loadBatches();
      await load(scope).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  async function startLevel(
    level: BatchLevel,
    snap: LevelBatch,
    opts?: { force?: boolean },
  ) {
    const force = Boolean(opts?.force);
    const label = batchLabel(level);
    const n = force ? (snap.n_total ?? snap.total ?? 0) : snap.n_missing;
    const cost = (
      force
        ? (snap.force_estimate_usd ?? snap.estimate_usd)
        : snap.estimate_usd
    ).toFixed(2);
    const mins = force
      ? (snap.force_estimate_minutes ?? snap.estimate_minutes)
      : snap.estimate_minutes;
    const ok = window.confirm(
      force
        ? `أعد توليد كل صور ${label}؟\nهيتمسح الجاهز ويتولّد تاني · ${n} صورة · تقريبًا $${cost} · ~${mins} دقيقة`
        : `ولّد كل صور ${label}؟\nناقص ${n} · تقريبًا $${cost} · ~${mins} دقيقة`,
    );
    if (!ok) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch('/api/v2/admin/levels/images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'start_level',
          level,
          ...(force ? { force: true } : {}),
        }),
      });
      const body = await readJsonBody<{
        message_eg?: string;
        error?: string;
        refused?: boolean;
      }>(res);
      if (res.status === 409 || body.refused) {
        setError(
          body.message_eg ??
            body.error ??
            (level === 'work'
              ? 'فيه توليد شغال لكروت الشغل'
              : 'فيه توليد شغال للمستوى ده'),
        );
        return;
      }
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setMessage(
        body.message_eg ??
          (force ? `اتبدأ إعادة توليد ${label}` : `اتبدأ توليد ${label}`),
      );
      await loadBatches();
      await load(level);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'failed');
    } finally {
      setBusy(false);
    }
  }

  async function levelAction(
    level: BatchLevel,
    action: 'stop' | 'continue' | 'retry_failed',
  ) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/v2/admin/levels/images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, level }),
      });
      const body = await readJsonBody<{
        message_eg?: string;
        error?: string;
        listed_only?: boolean;
        failed_keys?: string[];
      }>(res);
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      if (body.message_eg) setMessage(body.message_eg);
      if (body.listed_only && body.failed_keys?.length) {
        setMessage(`فاشلة (${body.failed_keys.length}): ${body.failed_keys.slice(0, 5).join(' · ')}`);
      }
      await loadBatches();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'failed');
    } finally {
      setBusy(false);
    }
  }

  async function downloadMap() {
    const res = await fetch('/api/v2/admin/levels/images?view=export');
    if (!res.ok) return;
    try {
      const json = await readJsonBody<{ images?: Record<string, unknown> }>(res);
      const blob = new Blob([JSON.stringify(json.images ?? {}, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'scene-images.json';
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'failed');
    }
  }

  async function downloadFailures(
    level: BatchLevel | 'all' = 'all',
  ) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/v2/admin/levels/images?view=failures&level=${encodeURIComponent(level)}`,
      );
      const json = await readJsonBody<{
        count?: number;
        failures?: unknown[];
        error?: string;
      }>(res);
      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
      const blob = new Blob([JSON.stringify(json, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `scene-image-failures-${level}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setMessage(`اتنزّلت الفاشلة (${json.count ?? 0})`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'failed');
    } finally {
      setBusy(false);
    }
  }

  function batchFor(level: BatchLevel): LevelBatch | undefined {
    return batches.find((b) => b.level === level);
  }

  function renderBatchCard(lv: BatchLevel) {
    const snap = batchFor(lv);
    const n = snap?.n_missing ?? 0;
    const nTotal = snap?.n_total ?? 0;
    const est = snap?.estimate_usd?.toFixed(2) ?? '…';
    const mins = snap?.estimate_minutes ?? '…';
    const forceEst = snap?.force_estimate_usd?.toFixed(2) ?? '…';
    const forceMins = snap?.force_estimate_minutes ?? '…';
    const label = batchLabel(lv);
    const held =
      snap?.status === 'running' ||
      snap?.status === 'paused' ||
      Boolean(snap?.busy);
    const showControls = held || Boolean(snap?.stalled);
    return (
      <div
        key={lv}
        className="space-y-2 rounded-lg border border-v2-rule bg-v2-paper-deep/40 p-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || held || n === 0}
            onClick={() => (snap ? void startLevel(lv, snap) : undefined)}
            className="min-h-11 flex-1 rounded-xl bg-v2-primary px-3 font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-white disabled:opacity-50"
          >
            ولّد كل صور {label} ({n})
          </button>
          <span className="text-xs text-v2-ink-muted">
            ~${est} · ~{mins} د
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || held || nTotal === 0}
            onClick={() =>
              snap ? void startLevel(lv, snap, { force: true }) : undefined
            }
            className="min-h-10 flex-1 rounded-xl border border-amber-300 bg-amber-50 px-3 font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-amber-900 disabled:opacity-50"
          >
            أعد توليد الكل ({nTotal})
          </button>
          <span className="text-xs text-v2-ink-muted">
            ~${forceEst} · ~{forceMins} د
          </span>
        </div>
        {snap?.progress_line ? (
          <p className="text-sm text-v2-ink">{snap.progress_line}</p>
        ) : null}
        {snap?.status === 'paused' && snap.busy_message_eg ? (
          <p className="text-sm text-v2-ink-muted">{snap.busy_message_eg}</p>
        ) : null}
        {snap?.stalled ? (
          <p className="text-sm font-semibold text-amber-900">
            {snap.stalled_message_eg ?? 'واقف · كمّل'}
          </p>
        ) : null}
        {showControls ? (
          <div className="flex flex-wrap gap-2">
            {snap?.status === 'running' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void levelAction(lv, 'stop')}
                className="min-h-9 rounded-lg border border-v2-rule px-3 text-xs font-semibold"
              >
                وقّف
              </button>
            ) : null}
            {snap?.status === 'paused' || snap?.stalled ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void levelAction(lv, 'continue')}
                className="min-h-9 rounded-lg bg-v2-primary px-3 text-xs font-semibold text-white"
              >
                كمّل
              </button>
            ) : null}
            <button
              type="button"
              disabled={busy}
              onClick={() => void levelAction(lv, 'retry_failed')}
              className="min-h-9 rounded-lg border border-amber-300 px-3 text-xs font-semibold text-amber-900"
            >
              جرّب الفاشلة تاني
            </button>
          </div>
        ) : null}
        {snap?.failed_keys?.length && snap.status === 'done' ? (
          <div className="space-y-1">
            <p className="text-xs text-amber-800">
              فاشلة: {snap.failed_keys.slice(0, 8).join(' · ')}
              {snap.failed_keys.length > 8 ? '…' : ''}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void downloadFailures(lv)}
              className="text-xs font-semibold text-amber-900 underline disabled:opacity-40"
            >
              نزّل الفاشلة ({snap.failed_keys.length})
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4" dir="rtl">
      <header className="space-y-1">
        <Link
          href="/v2-admin/flashcards"
          className="text-sm text-v2-primary"
        >
          ← الكروت
        </Link>
        <h1 className="font-[family-name:var(--font-v2-arabic)] text-xl font-bold text-v2-ink">
          مكتبة صور المستويات والشغل
        </h1>
        <p className="text-sm text-v2-ink-muted">
          مفاتيح scene.&lt;concept&gt; · التوليد شغل على السيرفر (إغلاق الصفحة
          ما يوقفش) · تحديث أوتوماتيك كل دقيقة وأنت بتولّد
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void refreshStatus()}
          className="min-h-10 rounded-lg border border-v2-rule px-4 text-sm font-bold text-v2-primary disabled:opacity-40"
        >
          حدّث الحالة
        </button>
      </header>

      <section className="space-y-3 rounded-xl border border-v2-rule bg-v2-card p-4">
        <h2 className="font-[family-name:var(--font-v2-arabic)] text-base font-bold">
          ولّد كل صور المستوى
        </h2>
        {LEVELS.map((lv) => renderBatchCard(lv))}
      </section>

      <section className="space-y-3 rounded-xl border border-v2-rule bg-v2-card p-4">
        <h2 className="font-[family-name:var(--font-v2-arabic)] text-base font-bold">
          صور كروت الشغل
        </h2>
        {renderBatchCard('work')}
      </section>

      <div className="flex flex-wrap gap-2">
        {PICKER_SCOPES.map((s) => (
          <button
            key={s}
            type="button"
            disabled={busy}
            onClick={() => {
              setReviewOnly(false);
              void onPick(s);
            }}
            className={`min-h-10 rounded-lg px-4 text-sm font-bold ${
              scope === s && !reviewOnly
                ? 'bg-v2-primary text-white'
                : 'bg-[#F2F5F4] text-v2-primary'
            }`}
          >
            {s === 'all_missing' ? 'كل الناقص' : s === 'work' ? 'الشغل' : s}
          </button>
        ))}
        <button
          type="button"
          disabled={busy}
          onClick={() => void openLibrary()}
          className={`min-h-10 rounded-lg px-4 text-sm font-bold ${
            libraryOpen && !reviewOnly
              ? 'bg-v2-primary text-white'
              : 'border border-v2-rule bg-v2-card text-v2-primary'
          }`}
        >
          اعرض الشبكة
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void openLibrary({ review: true })}
          className={`min-h-10 rounded-lg px-4 text-sm font-bold ${
            reviewOnly
              ? 'bg-amber-700 text-white'
              : 'border border-amber-300 bg-amber-50 text-amber-900'
          }`}
        >
          راجعها{reviewCount ? ` (${reviewCount})` : ''}
        </button>
      </div>

      {data?.decks?.length ? (
        <div className="flex flex-wrap gap-1">
          {data.decks.slice(0, 12).map((d) => (
            <button
              key={d.key}
              type="button"
              disabled={busy}
              onClick={() => void onPick(d.key)}
              className="rounded-full bg-v2-paper-deep px-2 py-1 text-xs text-v2-ink-muted"
            >
              {d.title_tl || d.key}
            </button>
          ))}
        </div>
      ) : null}

      {error ? <p className="text-sm text-amber-800">{error}</p> : null}
      {message ? <p className="text-sm text-v2-primary">{message}</p> : null}

      {data ? (
        <section className="space-y-2 rounded-xl border border-v2-rule bg-v2-card p-4">
          <p className="text-sm">
            النطاق: <strong>{data.scope}</strong>
          </p>
          <p className="text-sm">
            جاهزة: {data.ready} · ناقصة: {data.n_missing}
            {typeof data.reused === 'number' ? ` · أعاد استخدام ${data.reused}` : ''}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              disabled={busy}
              onClick={() => void downloadMap()}
              className="min-h-10 flex-1 rounded-xl border border-v2-rule text-sm font-semibold text-v2-primary"
            >
              نزّل الخريطة (JSON)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void downloadFailures(
                  scope === 'A1' ||
                    scope === 'A2' ||
                    scope === 'B1' ||
                    scope === 'work'
                    ? scope
                    : 'all',
                )
              }
              className="min-h-10 flex-1 rounded-xl border border-amber-300 text-sm font-semibold text-amber-900"
            >
              نزّل الفاشلة (JSON)
            </button>
          </div>
        </section>
      ) : null}

      {libraryOpen ? (
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-[family-name:var(--font-v2-arabic)] text-lg font-bold">
              الشبكة
              {libraryTotal
                ? ` · ${Math.min(library.length, LIBRARY_PREVIEW_LIMIT)} من ${libraryTotal}`
                : ''}
            </h2>
            <button
              type="button"
              className="text-sm text-v2-ink-muted underline"
              onClick={() => {
                setLibraryOpen(false);
                setLibrary([]);
                setReviewOnly(false);
              }}
            >
              اخفيها
            </button>
          </div>
          {library.length ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {library.map((cell) => {
                const thumb =
                  cloudinaryDisplayUrl(cell.url, {
                    aspect: '1:1',
                    width: 320,
                  }) ?? cell.url;
                return (
                  <article
                    key={cell.key}
                    className="rounded-xl border border-v2-rule bg-v2-card p-3 text-xs"
                  >
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={thumb}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="mb-2 aspect-square w-full rounded-lg object-cover"
                      />
                    ) : (
                      <div className="mb-2 flex aspect-square w-full items-center justify-center rounded-lg bg-v2-paper-deep text-v2-ink-muted">
                        {cell.status}
                      </div>
                    )}
                    <p className="font-mono text-[11px]">{cell.key}</p>
                    <p className="text-v2-ink-muted">
                      مستخدمة في: {cell.used_in.length} ديك
                    </p>
                    {cell.qa_note ? (
                      <p className="mt-1 text-amber-800" dir="ltr">
                        qa_note:{' '}
                        {typeof cell.qa_note === 'object'
                          ? JSON.stringify(cell.qa_note)
                          : String(cell.qa_note)}
                      </p>
                    ) : null}
                    <div className="mt-1 flex flex-wrap gap-2">
                      {cell.url ? (
                        <button
                          type="button"
                          className="text-v2-primary"
                          onClick={() =>
                            void navigator.clipboard.writeText(cell.url!)
                          }
                        >
                          انسخ الرابط
                        </button>
                      ) : null}
                      {cell.qa_note ? (
                        <button
                          type="button"
                          disabled={busy}
                          className="text-amber-800 underline disabled:opacity-40"
                          onClick={() => void addToFailures(cell.key)}
                        >
                          ضيفها للفاشلة
                        </button>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-v2-ink-muted">
              {busy ? 'بتحمّل…' : 'مفيش صور في المعاينة دي'}
            </p>
          )}
        </section>
      ) : null}
    </main>
  );
}
