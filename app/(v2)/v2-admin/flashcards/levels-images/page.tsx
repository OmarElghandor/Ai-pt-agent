'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';

type StatusPayload = {
  scope: string;
  n_missing: number;
  ready: number;
  deck_ids: string[];
  keys: string[];
  to_generate?: Array<{ item_id: string; key: string; status: string }>;
};

const SCOPES = ['A1', 'A2', 'B1'] as const;

export default function LevelsImagesAdminPage() {
  const [scope, setScope] = useState<string>('A1');
  const [data, setData] = useState<StatusPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async (s: string) => {
    setError(null);
    const res = await fetch(
      `/api/v2/admin/levels/images?scope=${encodeURIComponent(s)}`,
    );
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(
        typeof body.error === 'string' ? body.error : `HTTP ${res.status}`,
      );
    }
    const json = (await res.json()) as StatusPayload;
    setData(json);
    return json;
  }, []);

  async function onPick(s: string) {
    setScope(s);
    setBusy(true);
    try {
      await load(s);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'failed');
    } finally {
      setBusy(false);
    }
  }

  async function generateMissing() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/v2/admin/levels/images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope }),
      });
      const body = (await res.json()) as {
        n_missing?: number;
        message_eg?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setMessage(body.message_eg ?? `ناقص ${body.n_missing ?? 0}`);
      await load(scope);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4" dir="rtl">
      <header className="space-y-1">
        <Link
          href="/v2-admin/flashcards/work-images"
          className="text-sm text-v2-primary"
        >
          ← صور كروت الشغل
        </Link>
        <h1 className="font-[family-name:var(--font-v2-arabic)] text-xl font-bold text-v2-ink">
          صور كروت المستويات
        </h1>
        <p className="text-sm text-v2-ink-muted">
          اختار مستوى أو ديك · الزر بيعدّ الناقص من غير ما يكتب spec بنموذج
        </p>
      </header>

      <div className="flex flex-wrap gap-2">
        {SCOPES.map((s) => (
          <button
            key={s}
            type="button"
            disabled={busy}
            onClick={() => void onPick(s)}
            className={`min-h-10 rounded-lg px-4 text-sm font-bold ${
              scope === s
                ? 'bg-v2-primary text-white'
                : 'bg-[#F2F5F4] text-v2-primary'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {error ? (
        <p className="text-sm text-amber-800">{error}</p>
      ) : null}
      {message ? (
        <p className="text-sm text-v2-primary">{message}</p>
      ) : null}

      {data ? (
        <section className="space-y-2 rounded-xl border border-v2-rule bg-v2-card p-4">
          <p className="text-sm">
            النطاق: <strong>{data.scope}</strong>
          </p>
          <p className="text-sm">
            جاهزة: {data.ready} · ناقصة: {data.n_missing}
          </p>
          <button
            type="button"
            disabled={busy || data.n_missing === 0}
            onClick={() => void generateMissing()}
            className="min-h-11 w-full rounded-xl bg-v2-primary font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-white disabled:opacity-50"
          >
            ولّد الصور الناقصة ({data.n_missing})
          </button>
        </section>
      ) : (
        <p className="text-sm text-v2-ink-muted">اختار مستوى عشان نشوف العدد.</p>
      )}
    </main>
  );
}
