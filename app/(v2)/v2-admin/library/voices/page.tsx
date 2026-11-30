'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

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
};

type Settings = {
  model?: unknown;
  output_format?: unknown;
  monthly_char_limit?: unknown;
  speed_by_level?: Record<string, unknown>;
  check_script_text?: string;
  api_key_status?: 'set' | 'missing';
};

export default function LibraryVoicesPage() {
  const [voices, setVoices] = useState<Voice[]>([]);
  const [settings, setSettings] = useState<Settings>({});
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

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

  const missing = voices.filter((v) => v.status === 'missing').length;

  return (
    <main
      dir="rtl"
      className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 pb-12 font-[family-name:var(--font-v2-arabic)]"
    >
      <p className="text-sm text-v2-ink-muted">
        <Link href="/v2-admin/library" className="underline">
          المكتبة
        </Link>
        {' · الأصوات'}
      </p>
      <h1 className="text-2xl text-v2-ink">أصوات المكتبة</h1>
      <p className="text-sm text-v2-ink-muted">
        الـ voice ids في الـ env بس (<code className="text-xs">LIBRARY_VOICE_*</code>
        ). الصفحة دي للعرض والحالة — مش للتعديل.
      </p>
      {error ? (
        <p className="rounded-v2-row border border-v2-attention bg-v2-attention/15 px-3 py-2 text-sm">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="text-sm text-v2-success-text">{message}</p>
      ) : null}

      <div className="rounded-v2-card border border-v2-line bg-v2-card p-4 text-sm">
        <p>
          ELEVENLABS_API_KEY:{' '}
          <strong>
            {settings.api_key_status === 'set' ? 'set' : 'missing'}
          </strong>
        </p>
        <p>
          أصوات ناقصة: <strong>{missing}</strong> / {voices.length}
        </p>
        <p className="text-v2-ink-muted">
          model: {String(settings.model ?? '—')} · format:{' '}
          {String(settings.output_format ?? '—')}
        </p>
      </div>

      <div className="overflow-x-auto rounded-v2-card border border-v2-line bg-v2-card">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="border-b border-v2-line text-v2-ink-muted">
            <tr>
              <th className="px-3 py-2 text-start">key</th>
              <th className="px-3 py-2 text-start">who</th>
              <th className="px-3 py-2 text-start">gender</th>
              <th className="px-3 py-2 text-start">env</th>
              <th className="px-3 py-2 text-start">status</th>
              <th className="px-3 py-2 text-start">settings</th>
            </tr>
          </thead>
          <tbody>
            {voices.map((v) => (
              <tr key={v.key} className="border-b border-v2-line/60">
                <td className="px-3 py-2 font-[family-name:var(--font-v2-target)]" dir="ltr">
                  {v.key}
                </td>
                <td className="px-3 py-2">{v.who || '—'}</td>
                <td className="px-3 py-2">{v.gender ?? '—'}</td>
                <td
                  className="px-3 py-2 font-[family-name:var(--font-v2-target)] text-xs"
                  dir="ltr"
                >
                  {v.env_key}
                </td>
                <td className="px-3 py-2">
                  <span
                    className={
                      v.status === 'set'
                        ? 'text-v2-success-text'
                        : 'text-v2-attention'
                    }
                  >
                    {v.status === 'set' ? 'set' : 'missing'}
                  </span>
                </td>
                <td
                  className="px-3 py-2 font-[family-name:var(--font-v2-target)] text-xs text-v2-ink-muted"
                  dir="ltr"
                >
                  s={String(v.stability ?? '—')} · sim=
                  {String(v.similarity ?? '—')} · sty={String(v.style ?? '—')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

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
