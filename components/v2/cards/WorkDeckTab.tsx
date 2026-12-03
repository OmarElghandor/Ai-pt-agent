'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/v2/Icon';
import { PrimaryButton } from '@/components/v2/PrimaryButton';
import { ScreenLoading } from '@/components/v2/ScreenLoading';
import { cardsHref } from '@/components/v2/cards/href';
import { toArDigits } from '@/lib/v2/formatAr';
import type { WorkDeckTabHome } from '@/lib/v2/decks/workTab';

type Props = {
  dayOverride: number | null;
};

export function WorkDeckTab({ dayOverride }: Props) {
  const [home, setHome] = useState<WorkDeckTabHome | null>(null);
  const [error, setError] = useState(false);
  const [groupId, setGroupId] = useState<string | 'all'>('all');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        const res = await fetch('/api/v2/work-deck', {
          headers: tz ? { 'x-timezone': tz } : undefined,
        });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as WorkDeckTabHome;
        if (!cancelled) setHome(data);
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedGroup = useMemo(() => {
    if (!home || home.empty || groupId === 'all') return null;
    return home.groups.find((x) => x.id === groupId) ?? null;
  }, [home, groupId]);

  const dueToday = selectedGroup?.due_today ?? home?.due_today ?? 0;
  const newToday = selectedGroup?.new_today ?? home?.new_today ?? 0;

  if (error) {
    return (
      <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
        مش قادرين نحمّل كلام الشغل دلوقتي.
      </p>
    );
  }

  if (!home) {
    return <ScreenLoading label="بنجهّز كلام الشغل…" />;
  }

  if (home.empty || !home.deck_ref) {
    return (
      <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
        مفيش مجموعات شغل لسه.
      </p>
    );
  }

  /** Listing first; review starts from the deck detail CTA. */
  const listHref = cardsHref(`/cards/deck/${home.deck_ref}`, dayOverride, {
    group: groupId === 'all' ? undefined : groupId,
  });
  const deckHref = cardsHref(
    `/cards/deck/${home.deck_ref}`,
    dayOverride,
  );

  return (
    <div className="flex flex-col gap-4">
      <header className="rounded-v2-row bg-v2-card px-4 py-4 shadow-[var(--shadow-v2-soft)]">
        <p className="font-[family-name:var(--font-v2-display)] text-lg font-semibold text-v2-ink">
          {home.title_tl}
        </p>
        <p className="mt-1 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
          {home.title_ar}
        </p>
        <p className="mt-3 font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-primary">
          بتقولها {toArDigits(home.said)} · بتفهمها{' '}
          {toArDigits(home.understood)}
        </p>
        <p className="mt-1 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
          النهارده: {toArDigits(dueToday)} للمراجعة ·{' '}
          {toArDigits(newToday)} جديد
        </p>
      </header>

      <Link
        href={listHref}
        className="block rounded-v2-row bg-v2-primary px-4 py-4 text-center shadow-[var(--shadow-v2-soft)]"
      >
        <span className="font-[family-name:var(--font-v2-arabic)] text-base font-bold text-white">
          {groupId === 'all'
            ? 'راجع كلام الشغل'
            : `راجع · ${selectedGroup?.chip_ar ?? ''}`}
        </span>
      </Link>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setGroupId('all')}
          className={[
            'min-h-11 rounded-v2-chip px-3 font-[family-name:var(--font-v2-arabic)] text-sm font-semibold',
            groupId === 'all'
              ? 'bg-v2-primary text-white'
              : 'bg-v2-card text-v2-ink shadow-[var(--shadow-v2-soft)]',
          ].join(' ')}
        >
          الكل
        </button>
        {home.groups.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => setGroupId(g.id)}
            className={[
              'min-h-11 rounded-v2-chip px-3 font-[family-name:var(--font-v2-arabic)] text-sm font-semibold',
              groupId === g.id
                ? 'bg-v2-primary text-white'
                : 'bg-v2-card text-v2-ink shadow-[var(--shadow-v2-soft)]',
            ].join(' ')}
          >
            {g.chip_ar}
          </button>
        ))}
      </div>

      <Link
        href={deckHref}
        className="flex min-h-11 items-center justify-between gap-3 rounded-v2-row bg-v2-card px-4 py-3 shadow-[var(--shadow-v2-soft)]"
      >
        <div className="min-w-0">
          <p className="truncate font-[family-name:var(--font-v2-display)] text-base font-semibold text-v2-ink">
            {home.title_tl}
          </p>
          <p className="truncate font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
            {home.title_ar}
          </p>
        </div>
        <Icon name="arrow_back" size={20} className="shrink-0 text-v2-primary" />
      </Link>

      <ul className="flex flex-col gap-2">
        {home.groups
          .filter((g) => groupId === 'all' || g.id === groupId)
          .map((g) => {
            const href = cardsHref(
              `/cards/deck/${home.deck_ref!}`,
              dayOverride,
              { group: g.id },
            );
            return (
              <li key={g.id}>
                <Link
                  href={href}
                  className="flex min-h-11 items-center justify-between gap-3 rounded-v2-row bg-v2-paper-deep px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-ink">
                      {g.title_ar}
                    </p>
                    <p className="mt-0.5 font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
                      {toArDigits(g.due_today)} للمراجعة ·{' '}
                      {toArDigits(g.new_today)} جديد ·{' '}
                      {toArDigits(g.learned)} من {toArDigits(g.total)}
                    </p>
                  </div>
                  <Icon
                    name="arrow_back"
                    size={18}
                    className="shrink-0 text-v2-primary"
                  />
                </Link>
              </li>
            );
          })}
      </ul>

      {dueToday + newToday === 0 ? (
        <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
          مفيش كروت للنهارده في كلام الشغل.
        </p>
      ) : (
        <PrimaryButton href={listHref} className="w-full">
          ابدأ المراجعة
        </PrimaryButton>
      )}
    </div>
  );
}
