'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import LibrarySubNav from '@/components/v2/admin/LibrarySubNav';
import {
  arDigits,
  LibraryErrorCard,
} from '@/components/v2/admin/libraryAdminUi';

type BankMoment = {
  id: string;
  place: string;
  eg: string;
  must_say: string;
  archived: boolean;
  used_in: number;
};

const inputClass =
  'w-full rounded-v2-row border border-v2-line bg-v2-card px-3 py-2 text-sm text-v2-ink';
const smallBtn =
  'rounded-v2-row border border-v2-line px-3 py-1 text-sm disabled:opacity-40';

export default function LibraryMomentsPage() {
  const [moments, setMoments] = useState<BankMoment[]>([]);
  const [place, setPlace] = useState<string>('');
  const [showArchived, setShowArchived] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<{
    id: string;
    eg: string;
    must_say: string;
  } | null>(null);
  const [newRow, setNewRow] = useState({ eg: '', must_say: '' });

  const load = useCallback(async () => {
    const res = await fetch('/api/v2/admin/library/moments?archived=1');
    if (!res.ok) {
      setError(`تعذر التحميل (${res.status})`);
      return;
    }
    setMoments(((await res.json()) as { moments: BankMoment[] }).moments);
    setError(null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const places = useMemo(
    () => [...new Set(moments.map((m) => m.place))].sort(),
    [moments],
  );
  const activePlace = place || places[0] || '';
  const rows = moments.filter(
    (m) => m.place === activePlace && (showArchived || !m.archived),
  );

  async function send(
    url: string,
    method: string,
    body: unknown,
    key: string,
  ) {
    setBusy(key);
    setError(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? `تعذر الحفظ (${res.status})`);
        return false;
      }
      await load();
      return true;
    } finally {
      setBusy(null);
    }
  }

  async function addInline() {
    if (!activePlace || !newRow.eg.trim()) return;
    if (
      await send(
        '/api/v2/admin/library/moments',
        'POST',
        { place: activePlace, eg: newRow.eg, must_say: newRow.must_say },
        'add',
      )
    ) {
      setNewRow({ eg: '', must_say: '' });
    }
  }

  async function saveEdit() {
    if (!editing) return;
    if (
      await send(
        `/api/v2/admin/library/moments/${editing.id}`,
        'PATCH',
        { eg: editing.eg, must_say: editing.must_say },
        editing.id,
      )
    ) {
      setEditing(null);
    }
  }

  return (
    <main
      dir="rtl"
      className="flex w-full flex-1 flex-col gap-4 overflow-y-auto pb-12 font-[family-name:var(--font-v2-arabic)]"
    >
      <LibrarySubNav />
      <header>
        <h1 className="font-[family-name:var(--font-v2-display-ar)] text-3xl text-v2-ink">
          اللحظات
        </h1>
        <p className="mt-1 text-sm text-v2-ink-muted">
          بنك اللحظات حسب المكان. المأرشفة مخفية إلا لو فتحت العرض.
        </p>
      </header>

      {error ? (
        <LibraryErrorCard message={error} onRetry={() => void load()} />
      ) : null}

      <div role="tablist" className="flex flex-wrap gap-1.5">
        {places.map((p) => (
          <button
            key={p}
            type="button"
            role="tab"
            aria-selected={p === activePlace}
            onClick={() => setPlace(p)}
            dir="ltr"
            className={`rounded-v2-chip border px-3 py-1 text-sm ${
              p === activePlace
                ? 'border-transparent bg-v2-primary-tint text-v2-primary'
                : 'border-v2-line bg-v2-card text-v2-ink-muted'
            }`}
          >
            {p} (
            {arDigits(
              moments.filter((m) => m.place === p && !m.archived).length,
            )}
            )
          </button>
        ))}
      </div>

      <label className="flex items-center gap-2 text-sm text-v2-ink">
        <input
          type="checkbox"
          checked={showArchived}
          onChange={(e) => setShowArchived(e.target.checked)}
        />
        اعرض المأرشف
      </label>

      {activePlace ? (
        <div className="space-y-2 rounded-v2-card border border-dashed border-v2-primary/40 bg-v2-primary-tint/20 p-3">
          <p className="text-sm font-medium text-v2-ink">لحظة جديدة</p>
          <textarea
            rows={2}
            value={newRow.eg}
            placeholder="الوصف بالمصري"
            onChange={(e) => setNewRow({ ...newRow, eg: e.target.value })}
            className={inputClass}
          />
          <input
            dir="ltr"
            value={newRow.must_say}
            placeholder="must_say (اختياري)"
            onChange={(e) => setNewRow({ ...newRow, must_say: e.target.value })}
            className={`${inputClass} font-[family-name:var(--font-v2-target)]`}
          />
          <button
            type="button"
            disabled={busy !== null || !newRow.eg.trim()}
            onClick={() => void addInline()}
            className="rounded-v2-chip bg-v2-action px-3 py-1.5 text-sm text-white disabled:opacity-50"
          >
            ضيف
          </button>
        </div>
      ) : null}

      <ul className="space-y-2">
        {rows.length === 0 ? (
          <li className="text-sm text-v2-ink-muted">مفيش لحظات في المكان ده.</li>
        ) : null}
        {rows.map((m) => (
          <li
            key={m.id}
            className={`space-y-2 rounded-v2-card border border-v2-line bg-v2-card p-3 shadow-v2-soft ${
              m.archived ? 'opacity-60' : ''
            }`}
          >
            {editing?.id === m.id ? (
              <div className="space-y-2">
                <textarea
                  rows={2}
                  value={editing.eg}
                  onChange={(e) =>
                    setEditing({ ...editing, eg: e.target.value })
                  }
                  className={inputClass}
                />
                <input
                  dir="ltr"
                  value={editing.must_say}
                  placeholder="must_say (اختياري)"
                  onChange={(e) =>
                    setEditing({ ...editing, must_say: e.target.value })
                  }
                  className={`${inputClass} font-[family-name:var(--font-v2-target)]`}
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void saveEdit()}
                    className="rounded-v2-chip bg-v2-action px-3 py-1.5 text-sm text-white disabled:opacity-50"
                  >
                    حفظ
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    className={smallBtn}
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="text-sm text-v2-ink">{m.eg}</p>
                {m.must_say ? (
                  <p
                    dir="ltr"
                    className="text-start text-sm text-v2-ink-muted font-[family-name:var(--font-v2-target)]"
                  >
                    {m.must_say}
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-v2-ink-muted">
                    مستخدمة في {arDigits(m.used_in)} حلقة
                    {m.archived ? ' · مأرشفة' : ''}
                  </span>
                  <span className="flex-1" />
                  <button
                    type="button"
                    onClick={() =>
                      setEditing({
                        id: m.id,
                        eg: m.eg,
                        must_say: m.must_say,
                      })
                    }
                    className={smallBtn}
                  >
                    عدّل
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      void send(
                        `/api/v2/admin/library/moments/${m.id}`,
                        'PATCH',
                        { archived: !m.archived },
                        m.id,
                      )
                    }
                    className={smallBtn}
                  >
                    {m.archived ? 'رجّعها' : 'أرشف'}
                  </button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
