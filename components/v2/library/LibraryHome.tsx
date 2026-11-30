'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ImageSlot } from '@/components/v2/ImageSlot';
import {
  FORMAT_CHIPS,
  LEVEL_CHIPS,
  continueEpisode,
  filterHomeEpisodes,
  groupByLevel,
  type HomeEpisode,
} from '@/lib/v2/library/homeFilters';

const FORMAT_LABEL: Record<string, string> = {
  situation: 'موقف',
  phone_call: 'مكالمة',
  chat: 'دردشة',
  radio: 'راديو',
  class: 'حصة',
  gym: 'جيم',
  queue: 'طابور',
};

type Props = { episodes: HomeEpisode[] };

export function LibraryHome({ episodes }: Props) {
  const [q, setQ] = useState('');
  const [formatId, setFormatId] = useState('all');
  const [level, setLevel] = useState(0);

  const filtered = useMemo(
    () => filterHomeEpisodes(episodes, { q, formatId, level }),
    [episodes, q, formatId, level],
  );
  const cont = useMemo(() => continueEpisode(filtered), [filtered]);
  const groups = useMemo(() => groupByLevel(filtered), [filtered]);

  return (
    <main className="mx-auto flex w-full max-w-[390px] flex-1 flex-col gap-4 px-4 pb-28 pt-4">
      <h1 className="font-[family-name:var(--font-v2-display-ar)] text-3xl text-v2-ink">
        المكتبة
      </h1>
      <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
        قصص ومكالمات وبودكاست من الحياة الحقيقية
      </p>

      <label className="block">
        <span className="sr-only">بحث</span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ابحث عن قصة أو مكالمة..."
          className="w-full rounded-v2-pill border border-v2-line bg-v2-input px-4 py-2.5 font-[family-name:var(--font-v2-arabic)] text-sm"
        />
      </label>

      <div className="flex gap-2 overflow-x-auto pb-1" aria-label="format">
        {FORMAT_CHIPS.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setFormatId(c.id)}
            className={`shrink-0 rounded-v2-pill px-3 py-1.5 text-xs ${
              formatId === c.id
                ? 'bg-v2-primary text-white'
                : 'bg-v2-paper-deep text-v2-ink'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1" aria-label="level">
        {LEVEL_CHIPS.map((c) => (
          <button
            key={c.level}
            type="button"
            onClick={() => setLevel(c.level)}
            className={`shrink-0 rounded-v2-pill px-3 py-1.5 text-xs ${
              level === c.level
                ? 'bg-v2-primary-strong text-white'
                : 'bg-v2-paper-deep text-v2-ink'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {cont ? (
        <Link
          href={`/library/${cont.slug}`}
          className="flex items-center gap-3 rounded-v2-card bg-v2-card p-3 shadow-[var(--shadow-v2-soft)]"
        >
          <div className="min-w-0 flex-1">
            <p className="text-xs text-v2-ink-muted">كمّل من حيث وقفت</p>
            <p className="font-[family-name:var(--font-v2-arabic)] font-semibold">
              {cont.title_ar}
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-v2-primary text-white">
            ▶
          </span>
        </Link>
      ) : null}

      {groups.map((g) => (
        <section key={g.level} className="space-y-2">
          <h2 className="font-[family-name:var(--font-v2-arabic)] text-lg font-semibold text-v2-ink">
            {g.label}
          </h2>
          <ul className="flex flex-col gap-2">
            {g.items.map((ep) => (
              <li key={ep.slug}>
                <Link
                  href={`/library/${ep.slug}`}
                  className="flex items-center gap-3 rounded-v2-card bg-v2-card p-3 shadow-[var(--shadow-v2-soft)]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-[family-name:var(--font-v2-arabic)] font-semibold text-v2-ink">
                      {ep.finished ? '✓ ' : ''}
                      {ep.title_ar}
                    </p>
                    <p
                      dir="ltr"
                      className="text-start font-[family-name:var(--font-v2-target)] text-xs text-v2-ink-muted"
                    >
                      {ep.title_tl}
                    </p>
                    <p className="mt-1 text-xs text-v2-ink-muted">
                      {FORMAT_LABEL[ep.format] ?? ep.format}
                      {ep.duration_sec
                        ? ` · ${Math.max(1, Math.round(ep.duration_sec / 60))} د`
                        : ''}
                    </p>
                  </div>
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-v2-paper-deep">
                    <ImageSlot
                      variant="thumb"
                      src={ep.image_url}
                      alt=""
                      className="h-full w-full"
                    />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {!filtered.length ? (
        <p className="font-[family-name:var(--font-v2-arabic)] text-v2-ink-muted">
          مفيش حلقات بالفلاتر دي.
        </p>
      ) : null}
    </main>
  );
}
