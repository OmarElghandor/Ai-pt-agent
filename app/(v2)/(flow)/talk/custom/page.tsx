'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/v2/Icon';

type Topic = { id: string; topic_eg: string };

export default function CustomLessonsPickerPage() {
  const router = useRouter();
  const [topics, setTopics] = useState<Topic[]>([]);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetch('/api/v2/chat/lesson-topics')
      .then(async (r) => {
        if (!r.ok) return;
        const data = (await r.json()) as { topics?: Topic[] };
        setTopics(data.topics ?? []);
      })
      .catch(() => undefined);
  }, []);

  function openBank(topicId: string) {
    if (busy) return;
    router.push(`/talk/custom/chat?topic=${encodeURIComponent(topicId)}`);
  }

  function openTyped(e: React.FormEvent) {
    e.preventDefault();
    const text = custom.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    router.push(
      `/talk/custom/chat?q=${encodeURIComponent(text.startsWith('علّم') ? text : `علّمني ${text}`)}`,
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-[390px] flex-1 flex-col">
      <div className="flex flex-col gap-5 px-4 pb-8 pt-4">
        <header className="flex items-center gap-3">
          <Link
            href="/talk"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-v2-card text-v2-primary shadow-[var(--shadow-v2-soft)]"
            aria-label="رجوع"
          >
            <Icon name="arrow_forward" size={24} />
          </Link>
          <div>
            <h1 className="font-[family-name:var(--font-v2-display-ar)] text-2xl font-bold text-v2-primary">
              دروس مخصصة
            </h1>
            <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
              اختار موضوع، أو اكتب اللي عايز تتعلمه
            </p>
          </div>
        </header>

        {error ? (
          <p
            dir="rtl"
            className="rounded-xl bg-v2-card px-3 py-2 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-primary"
          >
            {error}
          </p>
        ) : null}

        <ul className="grid grid-cols-2 gap-3">
          {topics.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => openBank(t.id)}
                className="flex min-h-24 w-full flex-col items-start justify-center rounded-v2-card bg-v2-card px-4 py-4 text-start shadow-[var(--shadow-v2-soft)] transition hover:ring-2 hover:ring-v2-action disabled:opacity-60"
              >
                <span className="font-[family-name:var(--font-v2-display-ar)] text-lg font-bold text-v2-primary">
                  {t.topic_eg}
                </span>
              </button>
            </li>
          ))}
        </ul>

        <form onSubmit={openTyped} className="flex flex-col gap-2" dir="rtl">
          <label
            htmlFor="custom-topic"
            className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted"
          >
            علّمني…
          </label>
          <div className="flex gap-2">
            <input
              id="custom-topic"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              maxLength={100}
              placeholder="أحجز عند الحلاق"
              className="min-w-0 flex-1 rounded-v2-card border-0 bg-v2-card px-4 py-3 font-[family-name:var(--font-v2-arabic)] text-base text-v2-primary shadow-[var(--shadow-v2-soft)] outline-none ring-v2-action focus:ring-2"
            />
            <button
              type="submit"
              disabled={busy || !custom.trim()}
              className="rounded-v2-card bg-v2-primary px-4 py-3 font-[family-name:var(--font-v2-arabic)] text-base font-semibold text-white disabled:opacity-50"
            >
              يلا
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
