'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import LibrarySubNav from '@/components/v2/admin/LibrarySubNav';
import { LibraryErrorCard } from '@/components/v2/admin/libraryAdminUi';

type Daily = {
  day: string;
  script_usd: number;
  tokens_usd: number;
  rewrite_usd: number;
  elevenlabs_chars: number;
  image_usd: number;
};

type EpisodeRow = {
  slug: string;
  text_usd: number;
  audio_usd: number;
  image_usd: number;
  total_usd: number;
};

type CostPayload = {
  month: string;
  claude_usd: number;
  elevenlabs_chars: number;
  image_usd: number;
  monthly_cap: number | null;
  monthly_used: number;
  jobs_total_usd: number;
  daily: Daily[];
  episode_table: EpisodeRow[];
};

type SortKey = 'slug' | 'text_usd' | 'audio_usd' | 'image_usd' | 'total_usd';

function currentMonth(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export default function LibraryCostPage() {
  const [month, setMonth] = useState(currentMonth);
  const [data, setData] = useState<CostPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({
    key: 'total_usd',
    dir: -1,
  });

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch(
      `/api/v2/admin/library/cost?month=${encodeURIComponent(month)}`,
    );
    if (!res.ok) {
      setError(`تعذر التحميل (${res.status})`);
      return;
    }
    setData((await res.json()) as CostPayload);
  }, [month]);

  useEffect(() => {
    void load();
  }, [load]);

  const sorted = useMemo(() => {
    const rows = [...(data?.episode_table ?? [])];
    rows.sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      if (typeof av === 'string' && typeof bv === 'string') {
        return av.localeCompare(bv) * sort.dir;
      }
      return (Number(av) - Number(bv)) * sort.dir;
    });
    return rows;
  }, [data, sort]);

  function toggleSort(key: SortKey) {
    setSort((s) =>
      s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: -1 },
    );
  }

  const cap = data?.monthly_cap ?? 0;
  const used = data?.monthly_used ?? data?.elevenlabs_chars ?? 0;
  const capPct = cap > 0 ? Math.min(100, Math.round((used / cap) * 100)) : 0;
  const maxDaily = Math.max(
    1,
    ...(data?.daily ?? []).map(
      (d) =>
        d.script_usd +
        d.tokens_usd +
        d.rewrite_usd +
        d.image_usd +
        d.elevenlabs_chars / 100000,
    ),
  );

  return (
    <main
      dir="rtl"
      className="flex w-full flex-1 flex-col gap-5 overflow-y-auto pb-12 font-[family-name:var(--font-v2-arabic)]"
    >
      <LibrarySubNav />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-v2-display-ar)] text-3xl text-v2-ink">
            التكلفة
          </h1>
          <p className="mt-1 text-sm text-v2-ink-muted">تكلفة المكتبة حسب الشهر</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="rounded-v2-chip border border-v2-line px-3 py-1.5 text-sm"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
          >
            ←
          </button>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-v2-row border border-v2-line bg-v2-card px-3 py-1.5 text-sm"
            dir="ltr"
          />
          <button
            type="button"
            className="rounded-v2-chip border border-v2-line px-3 py-1.5 text-sm"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
          >
            →
          </button>
        </div>
      </header>

      {error ? (
        <LibraryErrorCard message={error} onRetry={() => void load()} />
      ) : null}

      {!data && !error ? (
        <div className="h-24 animate-pulse rounded-v2-card bg-v2-line/40" />
      ) : data ? (
        <>
          <section className="rounded-v2-card border border-v2-line bg-v2-card p-4 shadow-v2-soft">
            <div className="mb-2 flex justify-between text-sm">
              <span>ElevenLabs (حروف)</span>
              <span dir="ltr">
                {used.toLocaleString()} / {cap ? cap.toLocaleString() : '—'}
              </span>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-v2-line">
              <div
                className={`h-full rounded-full ${
                  capPct > 90 ? 'bg-[var(--color-v2-danger)]' : 'bg-v2-primary'
                }`}
                style={{ width: `${capPct}%` }}
              />
            </div>
            <div className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
              <p>Claude: ${data.claude_usd.toFixed(2)}</p>
              <p>صور: ${data.image_usd.toFixed(2)}</p>
              <p>إجمالي jobs: ${data.jobs_total_usd.toFixed(2)}</p>
            </div>
          </section>

          <section className="rounded-v2-card border border-v2-line bg-v2-card p-4 shadow-v2-soft">
            <h2 className="mb-3 text-lg font-medium">يوميًا</h2>
            {data.daily.length === 0 ? (
              <p className="text-sm text-v2-ink-muted">مفيش شغل في الشهر ده.</p>
            ) : (
              <div className="flex h-40 items-end gap-1 overflow-x-auto">
                {data.daily.map((d) => {
                  const total =
                    d.script_usd +
                    d.tokens_usd +
                    d.rewrite_usd +
                    d.image_usd +
                    d.elevenlabs_chars / 100000;
                  const h = Math.max(4, Math.round((total / maxDaily) * 100));
                  return (
                    <div
                      key={d.day}
                      className="flex w-8 flex-col items-center gap-1"
                      title={`${d.day}\nscript $${d.script_usd}\ntokens $${d.tokens_usd}\nrewrite $${d.rewrite_usd}\nEL ${d.elevenlabs_chars}\nimg $${d.image_usd}`}
                    >
                      <div
                        className="w-full rounded-t bg-v2-primary"
                        style={{ height: `${h}%` }}
                      />
                      <span className="text-[9px] text-v2-ink-muted" dir="ltr">
                        {d.day.slice(8)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="overflow-x-auto rounded-v2-card border border-v2-line bg-v2-card shadow-v2-soft">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-v2-paper-deep/40 text-xs text-v2-ink-muted">
                <tr>
                  {(
                    [
                      ['slug', 'الحلقة'],
                      ['text_usd', 'نص'],
                      ['audio_usd', 'صوت'],
                      ['image_usd', 'صور'],
                      ['total_usd', 'الإجمالي'],
                    ] as [SortKey, string][]
                  ).map(([key, label]) => (
                    <th key={key} className="px-3 py-2 text-start">
                      <button
                        type="button"
                        className="underline-offset-2 hover:underline"
                        onClick={() => toggleSort(key)}
                      >
                        {label}
                        {sort.key === key ? (sort.dir === -1 ? ' ↓' : ' ↑') : ''}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sorted.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-3 py-6 text-center text-v2-ink-muted"
                    >
                      مفيش
                    </td>
                  </tr>
                ) : (
                  sorted.map((r) => (
                    <tr key={r.slug} className="border-t border-v2-line">
                      <td className="px-3 py-2" dir="ltr">
                        {r.slug}
                      </td>
                      <td className="px-3 py-2" dir="ltr">
                        ${r.text_usd.toFixed(2)}
                      </td>
                      <td className="px-3 py-2" dir="ltr">
                        ${r.audio_usd.toFixed(2)}
                      </td>
                      <td className="px-3 py-2" dir="ltr">
                        ${r.image_usd.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 font-medium" dir="ltr">
                        ${r.total_usd.toFixed(2)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        </>
      ) : null}
    </main>
  );
}
