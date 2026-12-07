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
  reason: string | null;
};

type StatusPayload = {
  deck_id: string | null;
  title_tl?: string;
  title_ar?: string;
  n_missing: number;
  ready: number;
  failed: number;
  last_error: string | null;
  grid: GridCell[];
  cost_usd: number;
  left?: number;
  job_active?: boolean;
  needs_import?: boolean;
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
  if (status === 'failed' || status === 'blocked') return 'فاشلة';
  if (status === 'flagged') return 'مراجعة';
  if (status === 'generating' || status === 'queued') return 'بتتولّد';
  return 'ناقصة';
}

const DRAIN_INTERVAL_MS = 3500;

export default function WorkDeckImagesAdminPage() {
  const [data, setData] = useState<StatusPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [draining, setDraining] = useState(false);
  const [stepStats, setStepStats] = useState<DrainStepPayload | null>(null);
  const drainingRef = useRef(false);
  const inFlightDrain = useRef(false);
  const deckIdRef = useRef<string | null>(null);

  useEffect(() => {
    drainingRef.current = draining;
  }, [draining]);

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch(`/api/v2/admin/work-deck/images`);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(
        typeof body.error === 'string' ? body.error : `HTTP ${res.status}`,
      );
    }
    const json = (await res.json()) as StatusPayload;
    setData(json);
    deckIdRef.current = json.deck_id;
    return json;
  }, []);

  useEffect(() => {
    load().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : String(err));
    });
  }, [load]);

  const runDrainStep = useCallback(async () => {
    if (inFlightDrain.current || !drainingRef.current) return;
    inFlightDrain.current = true;
    try {
      const res = await fetch(`/api/v2/admin/work-deck/images`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'drain_step',
          deck_id: deckIdRef.current ?? undefined,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as DrainStepPayload & {
        error?: string;
      };
      if (!res.ok) {
        setError(body.error ?? `drain_step HTTP ${res.status}`);
        setDraining(false);
        return;
      }
      setStepStats({
        processed: body.processed ?? 0,
        ready: body.ready ?? 0,
        failed: body.failed ?? 0,
        left: body.left ?? 0,
        done: Boolean(body.done),
        keys: body.keys ?? [],
      });
      await load().catch(() => undefined);
      if (body.done || (body.left ?? 0) === 0) {
        setDraining(false);
        setMessage('خلصت الصور الناقصة.');
      }
    } finally {
      inFlightDrain.current = false;
    }
  }, [load]);

  useEffect(() => {
    if (!draining) return;
    const tick = () => {
      void runDrainStep();
    };
    tick();
    const id = window.setInterval(tick, DRAIN_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [draining, runDrainStep]);

  async function generateMissing() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/v2/admin/work-deck/images`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate_missing' }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof body.message === 'string'
            ? body.message
            : typeof body.error === 'string'
              ? body.error
              : typeof body.reason === 'string'
                ? body.reason
                : `HTTP ${res.status}`,
        );
      }
      setMessage(
        typeof body.message === 'string'
          ? body.message
          : body.imported
            ? 'اتعمل استيراد للشغل، والصور بتتولّد.'
            : 'بدأ توليد الصور الناقصة.',
      );
      await load();
      if (body.started || (body.enqueued ?? 0) > 0 || (body.n_missing ?? 0) > 0) {
        setDraining(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const n = data?.n_missing ?? 0;
  const ready = data?.ready ?? 0;
  const failed = data?.failed ?? 0;
  const cost = data?.cost_usd ?? 0;
  const lastError = data?.last_error;

  return (
    <main
      dir="rtl"
      style={{
        maxWidth: 960,
        margin: '0 auto',
        padding: '24px 16px 64px',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      <p style={{ marginBottom: 12 }}>
        <Link href="/v2-admin/flashcards?tab=official">← رجوع للكروت</Link>
      </p>
      <h1 style={{ fontSize: 22, marginBottom: 4 }}>صور كروت الشغل</h1>
      <p style={{ color: '#555', marginBottom: 20 }}>
        {data?.title_ar ?? 'الشغل'}
        {data?.title_tl ? ` · ${data.title_tl}` : ''}
      </p>

      <p style={{ marginBottom: 12, fontSize: 15 }}>
        ناقصة <strong>{n}</strong>
        {' · '}
        جاهزة <strong>{ready}</strong>
        {' · '}
        فاشلة <strong>{failed}</strong>
        {lastError ? (
          <>
            {' · '}
            <span style={{ color: '#a15c00' }}>آخر خطأ: {lastError}</span>
          </>
        ) : null}
        {' · '}
        التكلفة{' '}
        <strong>${cost.toFixed(2)}</strong>
      </p>

      {stepStats && draining ? (
        <p style={{ marginBottom: 12, color: '#444', fontSize: 14 }}>
          خطوة: عالجت {stepStats.processed} · باقي {stepStats.left}
          {stepStats.failed > 0 ? ` · فشل ${stepStats.failed}` : ''}
        </p>
      ) : null}

      <button
        type="button"
        disabled={busy || draining}
        onClick={() => void generateMissing()}
        style={{
          padding: '10px 18px',
          fontSize: 16,
          cursor: busy || draining ? 'wait' : 'pointer',
          marginBottom: 16,
        }}
      >
        {draining
          ? 'بتتولّد…'
          : busy
            ? 'جاري…'
            : `ولّد الصور الناقصة (${n})`}
      </button>

      {message ? (
        <p style={{ color: '#0a7', marginBottom: 12 }}>{message}</p>
      ) : null}
      {error ? (
        <p style={{ color: '#a15c00', marginBottom: 12 }}>{error}</p>
      ) : null}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
          gap: 12,
          marginTop: 8,
        }}
      >
        {(data?.grid ?? []).map((cell) => (
          <Link
            key={cell.key}
            href={`/v2-admin/flashcards/images/${encodeURIComponent(cell.key)}`}
            style={{
              textDecoration: 'none',
              color: 'inherit',
              border: '1px solid #ddd',
              borderRadius: 8,
              overflow: 'hidden',
              background: '#fafafa',
            }}
          >
            <div
              style={{
                aspectRatio: '1',
                background: '#eee',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {cell.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={cell.url}
                  alt={cell.tl}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <span style={{ fontSize: 12, color: '#888' }}>—</span>
              )}
            </div>
            <div style={{ padding: '6px 8px', fontSize: 12 }}>
              <div style={{ fontWeight: 600 }}>{statusChip(cell.status)}</div>
              <div
                style={{
                  marginTop: 2,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={cell.tl}
              >
                {cell.tl}
              </div>
            </div>
          </Link>
        ))}
      </div>
    </main>
  );
}
