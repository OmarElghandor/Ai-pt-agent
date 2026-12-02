'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import LibrarySubNav from '@/components/v2/admin/LibrarySubNav';
import {
  arDigits,
  LibraryErrorCard,
} from '@/components/v2/admin/libraryAdminUi';

type Voice = {
  key: string;
  who?: string;
  gender?: string | null;
  kind: string;
  env_key?: string;
  status?: 'set' | 'missing';
  stability?: unknown;
  similarity?: unknown;
  style?: unknown;
  approved: boolean;
  used_in?: number;
};

type Settings = {
  model?: unknown;
  output_format?: unknown;
  monthly_char_limit?: unknown;
  speed_by_level?: Record<string, unknown>;
  check_script_text?: string;
  api_key_status?: 'set' | 'missing';
};

const GROUPS: { id: string; label: string; match: (v: Voice) => boolean }[] = [
  {
    id: 'learner',
    label: 'الطالب',
    match: (v) => v.key === 'yassin' || v.key === 'learner_f' || v.kind === 'learner_f',
  },
  {
    id: 'hosts',
    label: 'المذيعين والمدرّسة',
    match: (v) => ['ines', 'nour', 'duarte', 'teresa'].includes(v.key),
  },
  {
    id: 'narrator',
    label: 'الراوي',
    match: (v) => v.key === 'narrator' || v.kind === 'narrator',
  },
  {
    id: 'pool',
    label: 'الـ pool',
    match: (v) => v.kind === 'pool',
  },
  {
    id: 'cast',
    label: 'الشخصيات',
    match: (v) =>
      v.kind === 'cast' &&
      !['yassin', 'learner_f', 'ines', 'nour', 'duarte', 'teresa', 'narrator'].includes(
        v.key,
      ),
  },
];

export default function LibraryVoicesPage() {
  const [voices, setVoices] = useState<Voice[]>([]);
  const [settings, setSettings] = useState<Settings>({});
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'missing'>('all');

  const load = useCallback(async () => {
    const res = await fetch('/api/v2/admin/library/voices/manage');
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    const json = (await res.json()) as {
      voices: Voice[];
      settings: Settings | null;
    };
    setVoices(json.voices);
    setSettings(json.settings ?? {});
    setError(null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveCheckScript(text: string) {
    setError(null);
    const res = await fetch('/api/v2/admin/library/voices/manage', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings: { check_script_text: text } }),
    });
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    setMessage('اتحفظ');
    await load();
  }

  const visible = useMemo(
    () =>
      filter === 'missing'
        ? voices.filter((v) => v.status === 'missing')
        : voices,
    [voices, filter],
  );

  const grouped = useMemo(() => {
    const used = new Set<string>();
    return GROUPS.map((g) => {
      const rows = visible.filter((v) => {
        if (used.has(v.key)) return false;
        if (g.match(v)) {
          used.add(v.key);
          return true;
        }
        return false;
      });
      return { ...g, rows };
    }).filter((g) => g.rows.length > 0);
  }, [visible]);

  const missing = voices.filter((v) => v.status === 'missing').length;
  const apiOk = settings.api_key_status === 'set';

  return (
    <main
      dir="rtl"
      className="flex w-full flex-1 flex-col gap-4 overflow-y-auto pb-12 font-[family-name:var(--font-v2-arabic)]"
    >
      <LibrarySubNav />
      <header>
        <h1 className="font-[family-name:var(--font-v2-display-ar)] text-3xl text-v2-ink">
          الأصوات
        </h1>
      </header>

      <p className="rounded-v2-row border border-v2-line bg-v2-note px-3 py-2 text-sm">
        الـ IDs بتتقرا من <code dir="ltr">.env.local</code>. بعد أي تعديل اعمل
        restart.
      </p>

      {error ? (
        <LibraryErrorCard message={error} onRetry={() => void load()} />
      ) : null}
      {message ? (
        <p className="text-sm text-v2-success-text">{message}</p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`rounded-v2-chip px-3 py-1.5 text-sm ${
            filter === 'all'
              ? 'bg-v2-primary-tint text-v2-primary'
              : 'border border-v2-line'
          }`}
        >
          الكل
        </button>
        <button
          type="button"
          onClick={() => setFilter('missing')}
          className={`rounded-v2-chip px-3 py-1.5 text-sm ${
            filter === 'missing'
              ? 'bg-v2-primary-tint text-v2-primary'
              : 'border border-v2-line'
          }`}
        >
          الناقص بس ({arDigits(missing)})
        </button>
      </div>

      <div className="rounded-v2-card border border-v2-line bg-v2-card p-4 text-sm space-y-1">
        <p>
          model:{' '}
          <span
            className={!settings.model ? 'text-v2-attention' : ''}
            dir="ltr"
          >
            {String(settings.model ?? 'ناقص')}
          </span>
        </p>
        <p>
          output format:{' '}
          <span
            className={!settings.output_format ? 'text-v2-attention' : ''}
            dir="ltr"
          >
            {String(settings.output_format ?? 'ناقص')}
          </span>
        </p>
        <p>
          الحد الشهري:{' '}
          <span
            className={!settings.monthly_char_limit ? 'text-v2-attention' : ''}
            dir="ltr"
          >
            {String(settings.monthly_char_limit ?? 'ناقص')}
          </span>
        </p>
        <p>
          ELEVENLABS_API_KEY:{' '}
          <strong className={apiOk ? 'text-v2-success-text' : 'text-v2-attention'}>
            {apiOk ? '✓' : 'ناقص'}
          </strong>
        </p>
        <p className="text-v2-ink-muted">
          السرعات:{' '}
          <span dir="ltr">
            {Object.entries(settings.speed_by_level ?? {})
              .map(([k, v]) => `${k}=${v}`)
              .join(' · ') || '—'}
          </span>
        </p>
      </div>

      {grouped.map((g) => (
        <section key={g.id} className="space-y-2">
          <h2 className="text-lg font-medium text-v2-ink">{g.label}</h2>
          <div className="overflow-x-auto rounded-v2-card border border-v2-line bg-v2-card">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b border-v2-line text-xs text-v2-ink-muted">
                <tr>
                  <th className="px-3 py-2 text-start">key</th>
                  <th className="px-3 py-2 text-start">مين</th>
                  <th className="px-3 py-2 text-start">النوع</th>
                  <th className="px-3 py-2 text-start">env</th>
                  <th className="px-3 py-2 text-start">الحالة</th>
                  <th className="px-3 py-2 text-start">مستخدم في</th>
                  <th className="px-3 py-2 text-start">الإعدادات</th>
                  <th className="px-3 py-2 text-start">عينة</th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map((v) => (
                  <tr key={v.key} className="border-b border-v2-line/60">
                    <td
                      className="px-3 py-2 font-[family-name:var(--font-v2-target)]"
                      dir="ltr"
                    >
                      {v.key}
                    </td>
                    <td className="px-3 py-2">{v.who || '—'}</td>
                    <td className="px-3 py-2">{v.kind}</td>
                    <td className="px-3 py-2">
                      {v.env_key ? (
                        <button
                          type="button"
                          dir="ltr"
                          className="font-[family-name:var(--font-v2-target)] text-xs text-v2-primary underline"
                          onClick={() => void navigator.clipboard?.writeText(v.env_key!)}
                        >
                          {v.env_key}
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={
                          v.status === 'set'
                            ? 'text-v2-success-text'
                            : 'text-v2-attention'
                        }
                      >
                        {v.status === 'set' ? '✓' : 'ناقص'}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <Link
                        href={`/v2-admin/library?q=${encodeURIComponent(v.key)}`}
                        className="text-v2-primary underline"
                      >
                        {arDigits(v.used_in ?? 0)} حلقة
                      </Link>
                    </td>
                    <td
                      className="px-3 py-2 font-[family-name:var(--font-v2-target)] text-xs text-v2-ink-muted"
                      dir="ltr"
                    >
                      s={String(v.stability ?? '—')} · sim=
                      {String(v.similarity ?? '—')} · sty=
                      {String(v.style ?? '—')}
                    </td>
                    <td className="px-3 py-2 text-xs text-v2-ink-muted">
                      {apiOk ? (
                        <button
                          type="button"
                          disabled
                          title="قريبًا"
                          className="underline opacity-50"
                        >
                          اسمع العينة
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <label className="block space-y-1 text-sm">
        <span>نص اختبار الصوت (check script)</span>
        <textarea
          className="min-h-24 w-full rounded border border-v2-line bg-v2-paper px-3 py-2"
          defaultValue={String(settings.check_script_text ?? '')}
          dir="ltr"
          id="check-script"
        />
        <button
          type="button"
          className="rounded-v2-chip bg-v2-action px-3 py-1 text-white"
          onClick={() => {
            const el = document.getElementById(
              'check-script',
            ) as HTMLTextAreaElement;
            void saveCheckScript(el.value);
          }}
        >
          احفظ النص
        </button>
      </label>
    </main>
  );
}
