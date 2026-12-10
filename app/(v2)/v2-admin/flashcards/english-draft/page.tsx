'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

type DraftRow = {
  id: string;
  tl: string;
  ar: string;
  meaning: Record<string, string>;
  pivot: { word?: string; sentence?: string } | null;
  concept: string | null;
  source: string | null;
};

export default function EnglishDraftAdminPage() {
  const [items, setItems] = useState<DraftRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch('/api/v2/admin/flashcards/english-draft');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as { items: DraftRow[] };
    setItems(json.items ?? []);
  }, []);

  useEffect(() => {
    load().catch((e: unknown) => {
      setError(e instanceof Error ? e.message : 'failed');
    });
  }, [load]);

  async function approve(id: string) {
    setBusy(true);
    try {
      await fetch('/api/v2/admin/flashcards/english-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approve', ids: [id] }),
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4" dir="rtl">
      <header>
        <Link href="/v2-admin/flashcards" className="text-sm text-v2-primary">
          ← الكروت
        </Link>
        <h1 className="font-[family-name:var(--font-v2-arabic)] text-xl font-bold">
          مسودات الإنجليزي
        </h1>
        <p className="text-sm text-v2-ink-muted">
          عناصر en_status: draft بعد الـ backfill
        </p>
      </header>
      {error ? <p className="text-sm text-amber-800">{error}</p> : null}
      <ul className="space-y-3">
        {items.map((row) => (
          <li
            key={row.id}
            className="rounded-xl border border-v2-rule bg-v2-card p-3 text-sm"
          >
            <p className="font-mono text-xs text-v2-ink-muted">{row.id}</p>
            <p dir="ltr">{row.tl}</p>
            <p>{row.meaning?.en ?? '—'}</p>
            <p className="text-xs text-v2-ink-muted">
              concept: {row.concept ?? '—'} · {row.source ?? '—'}
            </p>
            {row.pivot?.sentence ? (
              <p className="text-xs" dir="ltr">
                {row.pivot.sentence}
              </p>
            ) : null}
            <button
              type="button"
              disabled={busy}
              onClick={() => void approve(row.id)}
              className="mt-2 min-h-9 rounded-lg bg-v2-primary px-3 text-xs font-semibold text-white"
            >
              اعتماد
            </button>
          </li>
        ))}
      </ul>
      {!items.length && !error ? (
        <p className="text-sm text-v2-ink-muted">لا مسودات حالياً.</p>
      ) : null}
    </main>
  );
}