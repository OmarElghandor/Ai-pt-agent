'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/v2/Icon';
import { ImageSlot } from '@/components/v2/ImageSlot';
import { PrimaryButton } from '@/components/v2/PrimaryButton';
import { ProgressBar } from '@/components/v2/ProgressBar';
import { RichText } from '@/components/v2/RichText';
import { ScreenLoading } from '@/components/v2/ScreenLoading';
import { apiQuery, cardsHref } from '@/components/v2/cards/href';
import { toArDigits } from '@/lib/v2/formatAr';
import type {
  DecksListing,
  SituationDeckSummary,
  VerbDeckSummary,
} from '@/lib/v2/decks';

type TodayRes = {
  status: string;
  progress: { rated: number; total: number };
  tomorrow: number;
  mix: {
    recent: number;
    weak: number;
    older: number;
    window?: number;
    maint?: number;
  };
  cards: { item_id: string }[];
};

type Tab = 'situations' | 'work' | 'verbs' | 'themes' | 'learners';

type PublicTile = {
  id: string;
  title_tl: string;
  title_ar: string;
  word_count: number;
  added_count: number;
};

const VERB_TILE: Record<string, string> = {
  ar: 'text-v2-verb-ar-text',
  er: 'text-v2-verb-er',
  ir: 'text-v2-verb-ir-text',
  irregular: 'text-v2-verb-irregular',
};

export function CardsHome({ dayOverride }: { dayOverride: number | null }) {
  const [tab, setTab] = useState<Tab>('situations');
  const [listing, setListing] = useState<DecksListing | null>(null);
  const [today, setToday] = useState<TodayRes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [learnerDecks, setLearnerDecks] = useState<PublicTile[]>([]);
  const [themeDecks, setThemeDecks] = useState<PublicTile[]>([]);
  const [workDecks, setWorkDecks] = useState<PublicTile[]>([]);
  const [microSeries, setMicroSeries] = useState<
    Array<{
      id: string;
      slug: string;
      title_ar: string;
      title_tl: string;
      clip_count: number;
      finished_count: number;
      in_progress: boolean;
      official_deck_id: string | null;
      levels: number[];
    }>
  >([]);
  const [reviewMinutes, setReviewMinutes] = useState(14);
  const [reviewRounds, setReviewRounds] = useState(3);
  const [reviewRound, setReviewRound] = useState(1);
  const [reviewDone, setReviewDone] = useState(false);
  const [reviewInProgress, setReviewInProgress] = useState(false);
  const [masteryLine, setMasteryLine] = useState<string | null>(null);
  const [learnerSort, setLearnerSort] = useState<'popular' | 'new'>('popular');
  const [learnerQ, setLearnerQ] = useState('');

  useEffect(() => {
    let cancelled = false;
    const q = apiQuery(dayOverride);
    (async () => {
      try {
        const [dRes, tRes, sRes] = await Promise.all([
          fetch(`/api/v2/decks${q}`),
          fetch(`/api/v2/cards/today${q}`),
          fetch('/api/v2/me/summary'),
        ]);
        if (!dRes.ok) throw new Error(`decks ${dRes.status}`);
        if (!tRes.ok) throw new Error(`today ${tRes.status}`);
        const d = (await dRes.json()) as DecksListing;
        const t = (await tRes.json()) as TodayRes;
        if (!cancelled) {
          setListing(d);
          setToday(t);
          if (sRes.ok) {
            const s = (await sRes.json()) as {
              review?: {
                budget_minutes: number;
                rounds_total: number;
                rounds_done: number;
                done: boolean;
                in_progress: boolean;
              };
              mastery?: { line_eg: string };
            };
            if (s.review) {
              setReviewMinutes(s.review.budget_minutes);
              setReviewRounds(s.review.rounds_total);
              setReviewRound(Math.max(1, s.review.rounds_done + 1));
              setReviewDone(s.review.done);
              setReviewInProgress(s.review.in_progress);
            }
            if (s.mastery?.line_eg) setMasteryLine(s.mastery.line_eg);
          }
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'failed');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dayOverride]);

  useEffect(() => {
    if (tab !== 'learners' && tab !== 'themes' && tab !== 'work') return;
    let cancelled = false;
    (async () => {
      try {
        if (tab === 'learners') {
          const params = new URLSearchParams({ sort: learnerSort });
          if (learnerQ.trim()) params.set('q', learnerQ.trim());
          const res = await fetch(`/api/v2/custom-decks/public?${params}`);
          if (!res.ok) return;
          const data = (await res.json()) as { decks?: PublicTile[] };
          if (!cancelled) setLearnerDecks(data.decks ?? []);
        } else if (tab === 'work') {
          const res = await fetch('/api/v2/custom-decks/official?tab=work');
          if (!res.ok) return;
          const data = (await res.json()) as { decks?: PublicTile[] };
          if (!cancelled) setWorkDecks(data.decks ?? []);
        } else {
          const [res, microRes] = await Promise.all([
            fetch('/api/v2/custom-decks/official'),
            fetch('/api/v2/micro/series'),
          ]);
          if (res.ok) {
            const data = (await res.json()) as { decks?: PublicTile[] };
            if (!cancelled) setThemeDecks(data.decks ?? []);
          }
          if (microRes.ok) {
            const data = (await microRes.json()) as {
              continuing?: typeof microSeries;
              series?: typeof microSeries;
              all?: typeof microSeries;
            };
            if (!cancelled) setMicroSeries(data.all ?? []);
          }
        }
      } catch {
        /* quiet */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tab, learnerSort, learnerQ]);

  if (error) {
    return (
      <p className="font-[family-name:var(--font-v2-arabic)] text-v2-ink-muted">
        مش قادرين نحمّل الكروت دلوقتي.
      </p>
    );
  }

  if (!listing || !today) {
    return <ScreenLoading label="بنجهّز الكروت…" />;
  }

  const total = today.progress.total;
  const remaining = Math.max(0, total - today.progress.rated);
  const done = today.status === 'done' || (total > 0 && remaining === 0);
  const queueIds = new Set(today.cards.map((c) => c.item_id));

  return (
    <main className="flex flex-1 flex-col gap-6 pb-4">
      <header className="flex items-center justify-between gap-3">
        <h1 className="font-[family-name:var(--font-v2-display-ar)] text-[32px] font-bold leading-10 text-v2-primary">
          الكروت
        </h1>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-v2-primary-tint px-3 py-1 font-[family-name:var(--font-v2-arabic)] text-xs font-bold text-v2-primary">
            بتفهم {toArDigits(listing.understood)}
          </span>
          <span className="rounded-full bg-v2-action-tint px-3 py-1 font-[family-name:var(--font-v2-arabic)] text-xs font-bold text-v2-action">
            بتقول {toArDigits(listing.said)}
          </span>
        </div>
      </header>

      <section className="overflow-hidden rounded-v2-card bg-v2-primary p-4 text-white shadow-[var(--shadow-v2-soft)]">
        <div className="mb-3 flex items-start justify-between">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 font-[family-name:var(--font-v2-arabic)] text-xs font-semibold">
            <span className="h-1.5 w-1.5 rounded-full bg-v2-action" />
            مراجعة النهارده
          </span>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10">
            <Icon name="layers" size={24} className="text-white" />
          </span>
        </div>
        <h2 className="mb-1 font-[family-name:var(--font-v2-display-ar)] text-2xl font-bold leading-8">
          {reviewDone
            ? 'خلّصت مراجعة النهارده ✓'
            : reviewInProgress
              ? `جولة ${toArDigits(reviewRound)} من ${toArDigits(reviewRounds)}`
              : `مراجعة النهارده · ${toArDigits(reviewMinutes)} دقيقة · ${toArDigits(reviewRounds)} جولات`}
        </h2>
        <p className="mb-4 font-[family-name:var(--font-v2-arabic)] text-sm text-white/80">
          آخر ٣ دروس · تركيز على القواعد وبناء الجمل
        </p>
        {reviewDone ? null : (
          <PrimaryButton href="/review" className="w-full">
            {reviewInProgress ? 'كمّل' : 'ابدأ'}
          </PrimaryButton>
        )}
      </section>

      <section className="overflow-hidden rounded-v2-card bg-v2-card p-4 shadow-[var(--shadow-v2-soft)]">
        <div className="mb-2 flex items-start justify-between">
          <span className="inline-flex items-center gap-2 rounded-full bg-v2-primary-tint px-3 py-1 font-[family-name:var(--font-v2-arabic)] text-xs font-semibold text-v2-primary">
            كروت النهارده
          </span>
          {done ? (
            <span className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-primary">
              ✓
            </span>
          ) : null}
        </div>
        <h2 className="mb-1 font-[family-name:var(--font-v2-display-ar)] text-xl font-bold leading-7 text-v2-ink">
          {done
            ? `خلّصت ${toArDigits(total)} · بكرة ${toArDigits(today.tomorrow)}`
            : total === 0
              ? 'مفيش كروت النهارده'
              : `${toArDigits(total)} كارت · حوالي ٦ دقايق`}
        </h2>
        <p className="mb-3 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
          {toArDigits(
            (today.mix.recent ?? 0) +
              (today.mix.window ?? 0) +
              (today.mix.older ?? 0),
          )}{' '}
          من الدروس · {toArDigits(today.mix.weak)} بتغلط فيها ·{' '}
          {toArDigits(today.mix.maint ?? 0)} تثبيت
        </p>
        {done || total === 0 ? null : (
          <PrimaryButton
            href={cardsHref('/cards/review', dayOverride)}
            className="w-full"
          >
            ابدأ
          </PrimaryButton>
        )}
      </section>

      {masteryLine ? (
        <p className="rounded-v2-row bg-v2-primary-tint px-4 py-3 font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-primary">
          {masteryLine}
        </p>
      ) : null}

      {listing.weakCount > 0 ? (
        <Link
          href={cardsHref('/cards/deck/weak', dayOverride)}
          className="flex min-h-11 items-center justify-between gap-3 rounded-v2-row border-2 border-v2-action bg-v2-action-tint px-4 py-3"
        >
          <p className="font-[family-name:var(--font-v2-arabic)] text-base font-semibold text-v2-action">
            اللي بتغلط فيه · {toArDigits(listing.weakCount)} كروت
          </p>
          <span className="inline-flex items-center gap-1 font-[family-name:var(--font-v2-arabic)] text-sm font-bold text-v2-action">
            راجعهم
            <Icon name="arrow_back" size={20} />
          </span>
        </Link>
      ) : (
        <p className="flex min-h-11 items-center rounded-v2-row bg-v2-card px-4 py-3 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted shadow-[var(--shadow-v2-soft)]">
          مفيش حاجة بتغلط فيها ✓
        </p>
      )}

      <Link
        href={cardsHref('/cards/create', dayOverride)}
        className="flex min-h-11 items-center justify-between gap-3 rounded-v2-row bg-v2-card px-4 py-3 shadow-[var(--shadow-v2-soft)]"
      >
        <p className="font-[family-name:var(--font-v2-arabic)] text-base font-semibold text-v2-primary">
          اعمل مجموعة
        </p>
        <Icon name="arrow_back" size={20} className="text-v2-primary" />
      </Link>

      <div className="flex flex-wrap rounded-v2-chip bg-v2-paper-deep p-1">
        {(
          [
            ['situations', 'المواقف'],
            ['work', 'الشغل'],
            ['verbs', 'الأفعال'],
            ['themes', 'مواضيع'],
            ['learners', 'من المتعلمين'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={[
              'min-h-11 flex-1 rounded-v2-chip px-1 font-[family-name:var(--font-v2-arabic)] text-xs font-semibold sm:text-sm',
              tab === id
                ? 'bg-v2-card text-v2-primary shadow-[var(--shadow-v2-soft)]'
                : 'text-v2-ink-muted',
            ].join(' ')}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'learners' ? (
        <div className="flex flex-col gap-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setLearnerSort('popular')}
              className={[
                'min-h-11 flex-1 rounded-v2-chip font-[family-name:var(--font-v2-arabic)] text-sm',
                learnerSort === 'popular'
                  ? 'bg-v2-primary text-white'
                  : 'bg-v2-card text-v2-ink',
              ].join(' ')}
            >
              الأكثر
            </button>
            <button
              type="button"
              onClick={() => setLearnerSort('new')}
              className={[
                'min-h-11 flex-1 rounded-v2-chip font-[family-name:var(--font-v2-arabic)] text-sm',
                learnerSort === 'new'
                  ? 'bg-v2-primary text-white'
                  : 'bg-v2-card text-v2-ink',
              ].join(' ')}
            >
              الجديد
            </button>
          </div>
          <input
            value={learnerQ}
            onChange={(e) => setLearnerQ(e.target.value)}
            placeholder="دور…"
            className="min-h-11 rounded-v2-row border border-v2-mist bg-v2-card px-4 font-[family-name:var(--font-v2-arabic)] text-sm outline-none"
            dir="rtl"
          />
          <ul className="flex flex-col gap-3">
            {learnerDecks.map((d) => (
              <PublicDeckRow
                key={d.id}
                deck={d}
                href={cardsHref(`/cards/deck/custom:${d.id}`, dayOverride)}
              />
            ))}
            {learnerDecks.length === 0 ? (
              <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
                لسه مفيش مجموعات من المتعلمين.
              </p>
            ) : null}
          </ul>
        </div>
      ) : null}

      {tab === 'work' ? (
        <div className="flex flex-col gap-3">
          <ul className="flex flex-col gap-3">
            {workDecks.map((d) => (
              <PublicDeckRow
                key={d.id}
                deck={d}
                href={cardsHref(`/cards/deck/official:${d.id}`, dayOverride)}
                hideAdded
              />
            ))}
            {workDecks.length === 0 ? (
              <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
                مفيش مجموعات شغل لسه.
              </p>
            ) : null}
          </ul>
        </div>
      ) : null}

      {tab === 'themes' ? (
        <div className="flex flex-col gap-4">
          {microSeries.some((s) => s.in_progress) ? (
            <div>
              <h3 className="mb-2 font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-ink">
                مكمّل فيها
              </h3>
              <ul className="flex flex-col gap-3">
                {microSeries
                  .filter((s) => s.in_progress)
                  .map((s) => (
                    <MicroSeriesRow
                      key={s.id}
                      series={s}
                      dayOverride={dayOverride}
                    />
                  ))}
              </ul>
            </div>
          ) : null}
          <ul className="flex flex-col gap-3">
            {microSeries
              .filter((s) => !s.in_progress)
              .map((s) => (
                <MicroSeriesRow
                  key={s.id}
                  series={s}
                  dayOverride={dayOverride}
                />
              ))}
            {themeDecks
              .filter(
                (d) =>
                  !microSeries.some(
                    (s) => s.official_deck_id === d.id,
                  ),
              )
              .map((d) => (
                <PublicDeckRow
                  key={d.id}
                  deck={d}
                  href={cardsHref(`/cards/deck/official:${d.id}`, dayOverride)}
                  hideAdded
                />
              ))}
            {microSeries.length === 0 && themeDecks.length === 0 ? (
              <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
                مفيش مواضيع رسمية لسه.
              </p>
            ) : null}
          </ul>
        </div>
      ) : null}

      {tab === 'situations' ? (
        <ul className="flex flex-col gap-3">
          {listing.situations.map((deck) => (
            <SituationRow
              key={deck.id}
              deck={deck}
              dayOverride={dayOverride}
              queueIds={queueIds}
            />
          ))}
        </ul>
      ) : null}

      {tab === 'verbs' ? (
        listing.verbs.length === 0 ? (
          <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
            لسه ما قابلتش أفعال.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {listing.verbs.map((v) => (
              <VerbTile key={v.id} verb={v} dayOverride={dayOverride} />
            ))}
          </div>
        )
      ) : null}

      <details className="rounded-v2-row bg-v2-card px-4 py-3 shadow-[var(--shadow-v2-soft)]">
        <summary className="cursor-pointer font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-primary">
          اتخرّجت ✓ {toArDigits(listing.graduatedTotal)} كلمة وجملة
        </summary>
      </details>
    </main>
  );
}

function SituationRow({
  deck,
  dayOverride,
  queueIds,
}: {
  deck: SituationDeckSummary;
  dayOverride: number | null;
  queueIds: Set<string>;
}) {
  const todayCount = deck.item_ids.filter((id) => queueIds.has(id)).length;
  const generated = deck.generated ?? deck.total > 0;
  return (
    <li>
      <Link
        href={cardsHref(
          `/cards/deck/${encodeURIComponent(deck.id)}`,
          dayOverride,
        )}
        className="flex gap-3 rounded-v2-card bg-v2-card p-3 shadow-[var(--shadow-v2-soft)]"
      >
        <div className="relative shrink-0">
          <ImageSlot variant="deckRow" placeholderIcon="image" />
          <span
            className={[
              'absolute -bottom-1 -end-1 flex h-6 w-6 items-center justify-center rounded-full shadow-[var(--shadow-v2-soft)]',
              generated
                ? 'bg-v2-primary text-white'
                : 'bg-v2-paper-deep text-v2-ink-muted',
            ].join(' ')}
            title={generated ? 'اتعمل' : 'لسه'}
            aria-label={generated ? 'اتعمل' : 'لسه'}
          >
            <Icon
              name={generated ? 'auto_awesome' : 'pending'}
              size={20}
              fill={generated}
            />
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-v2-primary">
            <RichText
              segments={[
                { text: deck.situation_tl, lang: 'tl', bold: true },
                { text: ' · ', lang: 'tl' },
                { text: deck.situation_eg, lang: 'eg' },
              ]}
            />
          </p>
          <p className="mt-1 text-xs text-v2-ink-muted">
            <RichText segments={[{ text: `Dia ${deck.day}`, lang: 'tl' }]} />
          </p>
          <p className="mt-2 font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
            {toArDigits(deck.total)} كارت · {toArDigits(todayCount)} النهارده
          </p>
          <div className="mt-2">
            <ProgressBar
              value={deck.total ? deck.graduated / deck.total : 0}
              label={`${toArDigits(deck.graduated)} اتخرّجوا`}
            />
            <p className="mt-1 font-[family-name:var(--font-v2-arabic)] text-[11px] text-v2-ink-muted">
              {toArDigits(deck.graduated)} اتخرّجوا
            </p>
          </div>
        </div>
      </Link>
    </li>
  );
}

function VerbTile({
  verb,
  dayOverride,
}: {
  verb: VerbDeckSummary;
  dayOverride: number | null;
}) {
  const color = VERB_TILE[verb.verbClass] ?? VERB_TILE.irregular;
  return (
    <Link
      href={cardsHref(`/cards/deck/${encodeURIComponent(verb.id)}`, dayOverride)}
      className="flex flex-col gap-2 rounded-v2-card bg-v2-card p-4 shadow-[var(--shadow-v2-soft)]"
    >
      <p
        dir="ltr"
        className={[
          'font-[family-name:var(--font-v2-target)] text-2xl font-bold uppercase',
          color,
        ].join(' ')}
      >
        {verb.lemma}
      </p>
      <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
        {verb.meaning_ar}
      </p>
      {verb.irregular ? (
        <span className="inline-flex items-center gap-0.5 font-[family-name:var(--font-v2-arabic)] text-xs font-semibold text-v2-verb-irregular">
          <Icon name="bolt" size={20} />
          شاذ
        </span>
      ) : null}
      <ProgressBar
        value={verb.total ? verb.graduated / verb.total : 0}
        label={verb.graduated ? 'اتخرّج' : 'لسه'}
      />
    </Link>
  );
}

function PublicDeckRow({
  deck,
  href,
  hideAdded,
}: {
  deck: PublicTile;
  href: string;
  hideAdded?: boolean;
}) {
  return (
    <Link
      href={href}
      className="flex flex-col gap-1 rounded-v2-card bg-v2-card p-4 shadow-[var(--shadow-v2-soft)]"
    >
      <p className="font-[family-name:var(--font-v2-arabic)] text-base font-semibold text-v2-ink">
        {deck.title_ar}
      </p>
      <p
        dir="ltr"
        className="font-[family-name:var(--font-v2-target)] text-sm text-v2-ink-muted"
      >
        {deck.title_tl}
      </p>
      <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
        {toArDigits(deck.word_count)} كلمة
        {hideAdded
          ? null
          : ` · ضافوه ${toArDigits(deck.added_count)}`}
      </p>
    </Link>
  );
}

function MicroSeriesRow({
  series,
  dayOverride,
}: {
  series: {
    slug: string;
    title_ar: string;
    title_tl: string;
    clip_count: number;
    finished_count: number;
    official_deck_id: string | null;
    levels: number[];
  };
  dayOverride: number | null;
}) {
  const LEVEL = ['', 'سهل جداً', 'سهل', 'متوسط', 'أصعب شوية', 'صعب'];
  const levelLabel = series.levels
    .map((l) => LEVEL[l] ?? `L${l}`)
    .join(' · ');
  return (
    <li className="rounded-v2-card bg-v2-card p-4 shadow-[var(--shadow-v2-soft)]">
      <p className="font-[family-name:var(--font-v2-arabic)] text-base font-semibold text-v2-ink">
        {series.title_ar}
      </p>
      <p
        dir="ltr"
        className="font-[family-name:var(--font-v2-target)] text-sm text-v2-ink-muted"
      >
        {series.title_tl}
      </p>
      <p className="mt-1 font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
        {toArDigits(series.finished_count)}/{toArDigits(series.clip_count)} لقطة
        {levelLabel ? ` · ${levelLabel}` : ''}
      </p>
      <div className="mt-3 flex gap-2">
        <Link
          href={`/micro/${series.slug}`}
          className="flex-1 rounded-xl bg-v2-primary py-2 text-center text-sm text-white"
        >
          اتفرج
        </Link>
        {series.official_deck_id ? (
          <Link
            href={cardsHref(
              `/cards/deck/official:${series.official_deck_id}`,
              dayOverride,
            )}
            className="flex-1 rounded-xl bg-v2-paper-deep py-2 text-center text-sm text-v2-ink"
          >
            راجع
          </Link>
        ) : (
          <span className="flex-1 rounded-xl bg-v2-paper-deep/50 py-2 text-center text-sm text-v2-ink-muted">
            راجع
          </span>
        )}
      </div>
    </li>
  );
}
