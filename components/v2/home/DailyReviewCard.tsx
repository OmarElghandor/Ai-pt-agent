'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toArDigits } from '@/lib/v2/formatAr';

type HomeRow = {
  slot: 'morning' | 'evening';
  status: 'done' | 'ready' | 'locked';
  count: number;
  minutes: number;
  unlock_hour: number | null;
  label: string;
};

type WorkHomeRow = {
  status: 'done' | 'ready';
  count: number;
  minutes: number;
  label: string;
  href: string;
  deck_ref: string;
};

type HomePayload = {
  title: string;
  morning: HomeRow;
  evening: HomeRow;
  work_row?: WorkHomeRow | null;
  quiet_line: string;
  both_done: boolean;
  both_done_line: string | null;
  next_line: string | null;
  streak_extra_mark: boolean;
  evening_notification: string | null;
  level_label?: string | null;
  nudge?: { kind: 'down' | 'up'; message: string } | null;
};

type SoftLock = {
  message: string;
  continue_label: string;
  wait_label: string;
};

export function DailyReviewCard() {
  const [home, setHome] = useState<HomePayload | null>(null);
  const [softLock, setSoftLock] = useState<SoftLock | null>(null);
  const [showSoftLock, setShowSoftLock] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        const res = await fetch(
          `/api/v2/daily-review?tz=${encodeURIComponent(tz)}`,
          { headers: { 'x-timezone': tz } },
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          home: HomePayload | null;
          soft_lock?: SoftLock;
        };
        if (cancelled) return;
        setHome(data.home);
        if (data.soft_lock) setSoftLock(data.soft_lock);
        if (data.home?.evening_notification) {
          setToast(data.home.evening_notification);
        }
      } catch {
        // home card is best-effort
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  if (!home) return null;
  const payload = home;

  async function ackAndGo() {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      await fetch('/api/v2/daily-review', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'ack_soft_lock', tz }),
      });
    } catch {
      // continue anyway
    }
    setShowSoftLock(false);
    window.location.href = '/cards/review?session=evening';
  }

  function onEveningTap() {
    if (payload.evening.status === 'done') return;
    if (payload.evening.status === 'locked') {
      setShowSoftLock(true);
      return;
    }
    window.location.href = '/cards/review?session=evening';
  }

  return (
    <section className="relative space-y-3 rounded-2xl border border-v2-line bg-v2-card p-4 shadow-[var(--shadow-v2-soft)]">
      {toast ? (
        <p
          role="status"
          className="rounded-xl bg-v2-primary-tint px-3 py-2 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-primary"
        >
          {toast}
        </p>
      ) : null}

      <header className="flex items-baseline justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-[family-name:var(--font-v2-arabic)] text-lg font-bold text-v2-ink">
            {home.title}
          </h2>
          {home.level_label ? (
            <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
              {home.level_label}
            </p>
          ) : null}
        </div>
        {home.streak_extra_mark ? (
          <span
            aria-label="جلستين"
            className="flex gap-1"
            title="خلصت الجلستين"
          >
            <span className="size-2 rounded-full bg-v2-primary" />
            <span className="size-2 rounded-full bg-v2-primary" />
          </span>
        ) : home.morning.status === 'done' ? (
          <span className="size-2 rounded-full bg-v2-primary" aria-label="جلسة" />
        ) : null}
      </header>

      {home.both_done ? (
        <div className="space-y-3 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink">
          <div className="space-y-1">
            <p>{home.both_done_line}</p>
            {home.next_line ? (
              <p className="text-v2-ink-muted">{home.next_line}</p>
            ) : null}
          </div>
          {home.work_row ? (
            <div className="flex items-center justify-between gap-3">
              <p className="min-w-0 truncate text-sm text-v2-ink">
                {home.work_row.label}
              </p>
              {home.work_row.status === 'done' ? (
                <span className="shrink-0 text-sm text-v2-primary">✓</span>
              ) : (
                <Link
                  href={home.work_row.href}
                  className="shrink-0 rounded-xl bg-v2-primary px-3 py-1.5 text-sm font-semibold text-white"
                >
                  ابدأ
                </Link>
              )}
            </div>
          ) : null}
        </div>
      ) : (
        <ul className="space-y-2">
          <li className="flex items-center justify-between gap-3">
            <p className="min-w-0 truncate font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink">
              {home.morning.label}
            </p>
            {home.morning.status === 'done' ? (
              <span className="shrink-0 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-primary">
                ✓
              </span>
            ) : (
              <Link
                href="/cards/review?session=morning"
                className="shrink-0 rounded-xl bg-v2-primary px-3 py-1.5 font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-white"
              >
                ابدأ
              </Link>
            )}
          </li>
          <li className="flex items-center justify-between gap-3">
            <p
              className={`min-w-0 truncate font-[family-name:var(--font-v2-arabic)] text-sm ${
                home.evening.status === 'locked'
                  ? 'text-v2-ink-muted'
                  : 'text-v2-ink'
              }`}
            >
              {home.evening.label}
            </p>
            {home.evening.status === 'done' ? (
              <span className="shrink-0 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-primary">
                ✓
              </span>
            ) : home.evening.status === 'ready' ? (
              <button
                type="button"
                onClick={onEveningTap}
                className="shrink-0 rounded-xl bg-v2-primary px-3 py-1.5 font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-white"
              >
                ابدأ
              </button>
            ) : (
              <button
                type="button"
                onClick={onEveningTap}
                className="shrink-0 rounded-xl border border-v2-line px-3 py-1.5 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted"
              >
                {home.evening.unlock_hour != null
                  ? toArDigits(home.evening.unlock_hour)
                  : '…'}
              </button>
            )}
          </li>
          {home.work_row ? (
            <li className="flex items-center justify-between gap-3">
              <p className="min-w-0 truncate font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink">
                {home.work_row.label}
              </p>
              {home.work_row.status === 'done' ? (
                <span className="shrink-0 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-primary">
                  ✓
                </span>
              ) : (
                <Link
                  href={home.work_row.href}
                  className="shrink-0 rounded-xl bg-v2-primary px-3 py-1.5 font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-white"
                >
                  ابدأ
                </Link>
              )}
            </li>
          ) : null}
        </ul>
      )}

      {!home.both_done ? (
        <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
          {home.quiet_line}
        </p>
      ) : null}

      {home.nudge ? (
        <p
          role="status"
          className="rounded-xl bg-v2-nested px-3 py-2 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink"
        >
          {home.nudge.message}
        </p>
      ) : null}

      {showSoftLock && softLock ? (
        <div
          role="dialog"
          aria-modal="true"
          className="absolute inset-0 z-20 flex items-end rounded-2xl bg-black/30 p-3"
        >
          <div className="w-full space-y-3 rounded-xl bg-v2-card p-4 shadow-[var(--shadow-v2-soft)]">
            <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink">
              {softLock.message}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void ackAndGo()}
                className="flex-1 rounded-xl bg-v2-primary py-2 font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-white"
              >
                {softLock.continue_label}
              </button>
              <button
                type="button"
                onClick={() => setShowSoftLock(false)}
                className="flex-1 rounded-xl border border-v2-line py-2 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink"
              >
                {softLock.wait_label}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
