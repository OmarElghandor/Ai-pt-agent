'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

type SpikeImage = {
  key: string;
  status: string;
  type: string | null;
  url: string | null;
  cost_usd: number;
  qa_ok: boolean | null;
  prompt: string | null;
  model: string | null;
  ref_accepted: boolean | null;
};

type Payload = {
  n: number;
  ready: number;
  images: SpikeImage[];
};

export default function MaiSpikeImagesPage() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/v2/admin/images/mai-spike');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          typeof body.error === 'string' ? body.error : `HTTP ${res.status}`,
        );
      }
      setData((await res.json()) as Payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const priced =
    data?.images.filter((i) => i.cost_usd > 0) ?? [];
  const avg =
    priced.length > 0
      ? priced.reduce((s, i) => s + i.cost_usd, 0) / priced.length
      : null;

  return (
    <div className="mx-auto max-w-5xl" dir="rtl">
      <p className="text-sm text-v2-ink-muted">
        <Link href="/v2-admin/images" className="text-v2-action">
          ← الصور
        </Link>
      </p>
      <h1 className="mt-2 font-[family-name:var(--font-v2-display-ar)] text-2xl">
        تجربة MAI (G0)
      </h1>
      <p className="mt-2 text-sm text-v2-ink-muted">
        عشرين صورة من{' '}
        <span dir="ltr" className="font-mono text-xs">
          microsoft/mai-image-2.7-flash
        </span>{' '}
        عشان نقيس التكلفة والأسلوب. شغّل السكربت:{' '}
        <code dir="ltr" className="rounded bg-v2-surface px-1 text-xs">
          npx tsx scripts/v2/spike-mai-level-images.ts
        </code>
      </p>

      {loading && (
        <p className="mt-4 text-sm text-v2-ink-muted">بيحمّل…</p>
      )}
      {error && (
        <p className="mt-4 text-sm text-amber-700" role="alert">
          {error}
        </p>
      )}

      {data && (
        <>
          <p className="mt-4 text-sm">
            {data.ready} / {data.n} جاهزة
            {avg != null && Number.isFinite(avg) ? (
              <>
                {' '}
                · متوسط التكلفة ≈{' '}
                <span dir="ltr">${avg.toFixed(4)}</span> →{' '}
                <code dir="ltr" className="text-xs">
                  LEVEL_IMAGE_EXPECTED_COST
                </code>
              </>
            ) : null}
          </p>
          <button
            type="button"
            className="mt-2 text-sm text-v2-action underline"
            onClick={() => void load()}
          >
            حدّث
          </button>

          {data.images.length === 0 ? (
            <p className="mt-6 text-sm text-v2-ink-muted">
              مفيش صور تجربة لسه. شغّل السكربت الأول.
            </p>
          ) : (
            <ul className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2">
              {data.images.map((img) => (
                <li key={img.key} className="min-w-0">
                  <div className="aspect-square overflow-hidden bg-v2-surface">
                    {img.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={img.url}
                        alt={img.key}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-sm text-v2-ink-muted">
                        {img.status}
                      </div>
                    )}
                  </div>
                  <p className="mt-2 font-mono text-xs" dir="ltr">
                    {img.key}
                  </p>
                  <p className="mt-1 text-xs text-v2-ink-muted" dir="ltr">
                    {img.type ?? '—'} · ${img.cost_usd.toFixed(4)}
                    {img.qa_ok == null
                      ? ''
                      : img.qa_ok
                        ? ' · QA ok'
                        : ' · QA fail'}
                    {img.ref_accepted == null
                      ? ''
                      : img.ref_accepted
                        ? ' · ref ok'
                        : ' · ref no'}
                  </p>
                  {img.prompt ? (
                    <p
                      className="mt-1 line-clamp-3 text-xs text-v2-ink-muted"
                      dir="ltr"
                      title={img.prompt}
                    >
                      {img.prompt}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
