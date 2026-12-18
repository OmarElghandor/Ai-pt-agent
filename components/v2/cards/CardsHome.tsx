'use client';

import Link from 'next/link';
import {
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { Icon } from '@/components/v2/Icon';
import { ScreenLoading } from '@/components/v2/ScreenLoading';
import { WeekProgressBar } from '@/components/v2/home/WeekProgressBar';
import { WorkDeckTab } from '@/components/v2/cards/WorkDeckTab';
import { apiQuery, cardsHref } from '@/components/v2/cards/href';
import { toArDigits } from '@/lib/v2/formatAr';
import type {
  DecksListing,
  LevelsDeckRow,
  LevelsTabHome,
  SituationDeckSummary,
  VerbDeckSummary,
} from '@/lib/v2/decks';
import { chunkLevelsDecks } from '@/lib/v2/decks/levelsWeekChunks';
import {
  clearLevelsHomeCache,
  loadLevelsHomeProgressive,
} from '@/components/v2/cards/levelsHomeCache';

type TodayRes = {
  status: string;
  progress: { rated: number; total: number };
  tomorrow: number;
  return_after_break_line?: string | null;
  mix: {
    recent: number;
    weak: number;
    older: number;
    window?: number;
    maint?: number;
  };
  cards: { item_id: string }[];
};

type CardsContinueChip = {
  deck_ref: string;
  title_ar: string;
  title_tl: string;
  learned: number;
  total: number;
  mode: 'study' | 'browse';
  mode_label: string;
};

type CardsHomeContinueRes = {
  pinned: CardsContinueChip | null;
  chips: CardsContinueChip[];
};

type Tab =
  | 'levels'
  | 'lessons'
  | 'work'
  | 'verbs'
  | 'themes'
  | 'learners';

type PublicTile = {
  id: string;
  title_tl: string;
  title_ar: string;
  word_count: number;
  added_count: number;
};

type MicroSeries = {
  id: string | null;
  slug: string;
  title_ar: string;
  title_tl: string;
  clip_count: number;
  finished_count: number;
  in_progress: boolean;
  official_deck_id: string | null;
  levels: number[];
};

/** Main home = vocab levels; lesson situation decks live under الدروس. */
const TABS: ReadonlyArray<[Tab, string]> = [
  ['levels', 'المستويات'],
  ['lessons', 'الدروس'],
  ['work', 'الشغل'],
  ['verbs', 'الأفعال'],
  ['themes', 'مواضيع'],
  ['learners', 'من المتعلمين'],
];

const TILE_SHADOW = 'shadow-[0_8px_24px_-4px_rgba(23,31,29,0.04)]';

/** Simple substring: any query letters that appear in a title show the row. */
function titleMatches(q: string, ...titles: Array<string | null | undefined>) {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return titles.some((t) => (t ?? '').toLowerCase().includes(needle));
}

function pickShorter(a: string, b: string) {
  const aa = a.trim();
  const bb = b.trim();
  if (!aa) return bb;
  if (!bb) return aa;
  return aa.length <= bb.length ? aa : bb;
}

export function CardsHome({ dayOverride }: { dayOverride: number | null }) {
  const [tab, setTab] = useState<Tab>('levels');
  const [searchQ, setSearchQ] = useState('');
  const [listing, setListing] = useState<DecksListing | null>(null);
  const [today, setToday] = useState<TodayRes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [learnerDecks, setLearnerDecks] = useState<PublicTile[]>([]);
  const [themeDecks, setThemeDecks] = useState<PublicTile[]>([]);
  const [levelsHome, setLevelsHome] = useState<LevelsTabHome | null>(null);
  const [levelsLoading, setLevelsLoading] = useState(false);
  const [levelsScrolled, setLevelsScrolled] = useState(false);
  const pathDeckRef = useRef<HTMLDivElement | null>(null);
  const [microSeries, setMicroSeries] = useState<MicroSeries[]>([]);
  const [reviewMinutes, setReviewMinutes] = useState(14);
  const [reviewRounds, setReviewRounds] = useState(3);
  const [reviewRound, setReviewRound] = useState(1);
  const [reviewDone, setReviewDone] = useState(false);
  const [reviewInProgress, setReviewInProgress] = useState(false);
  const [masteryLine, setMasteryLine] = useState<string | null>(null);
  const [learnerSort, setLearnerSort] = useState<'popular' | 'new'>('popular');
  const [continueDecks, setContinueDecks] = useState<CardsHomeContinueRes | null>(
    null,
  );

  useEffect(() => {
    try {
      const t = new URLSearchParams(window.location.search).get('tab');
      if (t && TABS.some(([id]) => id === t)) setTab(t as Tab);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const q = apiQuery(dayOverride);
    (async () => {
      try {
        const [dRes, tRes, sRes, homeRes] = await Promise.all([
          fetch(`/api/v2/decks${q}`),
          fetch(`/api/v2/cards/today${q}`),
          fetch('/api/v2/me/summary'),
          fetch('/api/v2/cards/home', {
            headers: (() => {
              try {
                const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
                return tz ? { 'x-timezone': tz } : undefined;
              } catch {
                return undefined;
              }
            })(),
          }),
        ]);
        if (!dRes.ok) throw new Error(`decks ${dRes.status}`);
        if (!tRes.ok) throw new Error(`today ${tRes.status}`);
        const d = (await dRes.json()) as DecksListing;
        const t = (await tRes.json()) as TodayRes;
        if (!cancelled) {
          setListing(d);
          setToday(t);
          if (homeRes.ok) {
            const home = (await homeRes.json()) as CardsHomeContinueRes;
            setContinueDecks(home);
          }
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
    if (
      tab !== 'learners' &&
      tab !== 'themes' &&
      tab !== 'levels'
    ) {
      return;
    }
    let cancelled = false;
    const ac = new AbortController();
    (async () => {
      try {
        if (tab === 'learners') {
          const params = new URLSearchParams({ sort: learnerSort });
          const res = await fetch(`/api/v2/custom-decks/public?${params}`);
          if (res.ok) {
            const data = (await res.json()) as { decks?: PublicTile[] };
            if (!cancelled) setLearnerDecks(data.decks ?? []);
          }
        }
        if (tab === 'themes') {
          const [res, microRes] = await Promise.all([
            fetch('/api/v2/custom-decks/official'),
            fetch('/api/v2/micro/series'),
          ]);
          if (res.ok) {
            const data = (await res.json()) as { decks?: PublicTile[] };
            if (!cancelled) setThemeDecks(data.decks ?? []);
          }
          if (microRes.ok) {
            const data = (await microRes.json()) as { all?: MicroSeries[] };
            if (!cancelled) setMicroSeries(data.all ?? []);
          }
        }
        if (tab === 'levels') {
          setLevelsLoading(true);
          setLevelsScrolled(false);
          try {
            await loadLevelsHomeProgressive({
              signal: ac.signal,
              onUpdate: (home) => {
                if (cancelled) return;
                setLevelsHome(home);
                // First paint (meta or A1) ends the full-tab spinner.
                setLevelsLoading(false);
              },
            });
          } catch (e) {
            if (cancelled || (e instanceof DOMException && e.name === 'AbortError')) {
              return;
            }
            setLevelsHome(null);
            setLevelsLoading(false);
          }
        }
      } catch {
        if (!cancelled) setLevelsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      ac.abort();
    };
  }, [tab, learnerSort]);

  useEffect(() => {
    if (tab !== 'levels' || levelsLoading || levelsScrolled) return;
    if (!levelsHome?.path_deck_key || !pathDeckRef.current) return;
    pathDeckRef.current.scrollIntoView({
      block: 'center',
      behavior: 'smooth',
    });
    setLevelsScrolled(true);
  }, [tab, levelsLoading, levelsScrolled, levelsHome]);

  async function pickStartingLevel(level: 'A1' | 'A2' | 'B1') {
    clearLevelsHomeCache();
    setLevelsLoading(true);
    setLevelsScrolled(false);
    const res = await fetch('/api/v2/levels-deck', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ starting_level: level }),
    });
    if (!res.ok) {
      setLevelsLoading(false);
      return;
    }
    try {
      await loadLevelsHomeProgressive({
        force: true,
        onUpdate: (home) => {
          setLevelsHome(home);
          setLevelsLoading(false);
        },
      });
    } catch {
      setLevelsHome(null);
      setLevelsLoading(false);
    }
  }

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
  const duePillCount = remaining > 0 ? remaining : total;

  const situations = listing.situations.filter((d) =>
    titleMatches(
      searchQ,
      d.situation_tl,
      d.situation_eg,
      d.title_tl,
      d.title_ar,
    ),
  );
  const verbs = listing.verbs.filter((v) =>
    titleMatches(searchQ, v.lemma, v.meaning_ar),
  );
  const themesFiltered = themeDecks.filter((d) =>
    titleMatches(searchQ, d.title_tl, d.title_ar),
  );
  const learnersFiltered = learnerDecks.filter((d) =>
    titleMatches(searchQ, d.title_tl, d.title_ar),
  );
  const levelsDecksFiltered = (levelsHome?.decks ?? []).filter((d) =>
    titleMatches(
      searchQ,
      d.title_tl,
      d.title_ar,
      d.level,
      d.topic_id,
      d.key,
    ),
  );
  const microFiltered = microSeries.filter((s) =>
    titleMatches(searchQ, s.title_tl, s.title_ar),
  );

  const showLevels = tab === 'levels';
  const showLessons = tab === 'lessons';
  const showVerbs = tab === 'verbs';
  const showThemes = tab === 'themes';
  const showLearners = tab === 'learners';

  return (
    <main className="flex flex-1 flex-col gap-4 pb-4">
      {/* Title + due pill — Stitch */}
      <section className="flex items-center justify-between gap-3">
        <h1 className="font-[family-name:var(--font-v2-display-ar)] text-[24px] font-semibold leading-8 text-v2-ink">
          الكروت
        </h1>
        <div className="inline-flex items-center gap-1.5 rounded-full border border-[#D5DEDA] bg-[#F2F5F4] px-3 py-1.5">
          <span className="h-2 w-2 shrink-0 rounded-full bg-v2-primary" />
          <span className="font-[family-name:var(--font-v2-arabic)] text-[12px] font-semibold leading-4 text-[#5F6B67]">
            {duePillCount > 0
              ? `${toArDigits(duePillCount)} كارت للمراجعة اليوم`
              : 'مفيش كروت النهاردة'}
          </span>
        </div>
      </section>

      {continueDecks?.pinned ? (
        <ContinueStudyingBlock
          pinned={continueDecks.pinned}
          chips={continueDecks.chips.slice(1)}
          dayOverride={dayOverride}
        />
      ) : null}

      {today.return_after_break_line ? (
        <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-[#5F6B67]">
          {today.return_after_break_line}
        </p>
      ) : null}

      {/* Compact cards banner — Stitch surface-container-low */}
      <section
        className={`flex items-center justify-between gap-3 rounded-2xl border border-[#D5DEDA] bg-[#F0F4F3] px-4 py-3 ${TILE_SHADOW}`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#89f5e7]/60 text-[#005049]">
            <Icon name="bolt" size={20} fill />
          </div>
          <div className="min-w-0">
            <p className="truncate font-[family-name:var(--font-v2-arabic)] text-[14px] font-semibold leading-5 text-v2-ink">
              {done
                ? `خلّصت ${toArDigits(total)} · بكرة ${toArDigits(today.tomorrow)}`
                : total === 0
                  ? 'مفيش كروت النهارده'
                  : `كروت النهارده · ${toArDigits(total)} كارت`}
            </p>
            <p className="font-[family-name:var(--font-v2-arabic)] text-[14px] leading-5 text-[#5F6B67]">
              جلسة سريعة لتثبيت النطق
            </p>
          </div>
        </div>
        {done || total === 0 ? null : (
          <Link
            href={cardsHref('/cards/review', dayOverride)}
            className="inline-flex h-9 shrink-0 items-center rounded-lg bg-v2-primary px-4 font-[family-name:var(--font-v2-arabic)] text-[12px] font-semibold text-white active:scale-95"
          >
            ابدأ
          </Link>
        )}
      </section>

      {/* Compact review banner (product need; same Stitch chrome) */}
      <section
        className={`flex items-center justify-between gap-3 rounded-2xl border border-[#D5DEDA] bg-white px-4 py-3 ${TILE_SHADOW}`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#89f5e7]/60 text-[#005049]">
            <Icon name="layers" size={20} />
          </div>
          <div className="min-w-0">
            <p className="truncate font-[family-name:var(--font-v2-arabic)] text-[14px] font-semibold leading-5 text-v2-ink">
              {reviewDone
                ? 'خلّصت مراجعة النهارده ✓'
                : reviewInProgress
                  ? `جولة ${toArDigits(reviewRound)} من ${toArDigits(reviewRounds)}`
                  : `مراجعة النهارده · ${toArDigits(reviewMinutes)} دقيقة`}
            </p>
            <p className="font-[family-name:var(--font-v2-arabic)] text-[14px] leading-5 text-[#5F6B67]">
              آخر ٣ دروس · قواعد وجمل
            </p>
          </div>
        </div>
        {reviewDone ? null : (
          <Link
            href="/review"
            className="inline-flex h-9 shrink-0 items-center rounded-lg bg-v2-primary px-4 font-[family-name:var(--font-v2-arabic)] text-[12px] font-semibold text-white active:scale-95"
          >
            {reviewInProgress ? 'كمّل' : 'ابدأ'}
          </Link>
        )}
      </section>

      {/* Search — directly under banners like Stitch */}
      <section className="flex h-10 items-center gap-2 rounded-xl border border-[#D5DEDA] bg-[#F7F9F8] px-3">
        <Icon name="search" size={20} className="shrink-0 text-[#5F6B67]" />
        <input
          type="search"
          value={searchQ}
          onChange={(e) => setSearchQ(e.target.value)}
          placeholder="ابحث عن مجموعة..."
          aria-label="ابحث عن مجموعة"
          className="w-full border-none bg-transparent p-0 font-[family-name:var(--font-v2-arabic)] text-[14px] text-v2-ink outline-none placeholder:text-[#5F6B67] focus:ring-0"
          dir="rtl"
        />
      </section>

      {/* Filter chips */}
      <section
        aria-label="تصنيفات الكروت"
        className="no-scrollbar -mx-1 flex items-center gap-2 overflow-x-auto px-1 py-0.5"
        role="tablist"
      >
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={[
              'shrink-0 rounded-full px-3.5 py-1.5 font-[family-name:var(--font-v2-arabic)] text-[12px] font-semibold leading-4 transition active:scale-95',
              tab === id
                ? 'bg-v2-primary text-white'
                : 'border border-[#D5DEDA] bg-[#F2F5F4] text-[#5F6B67]',
            ].join(' ')}
          >
            {label}
          </button>
        ))}
      </section>

      {tab === 'learners' ? (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setLearnerSort('popular')}
            className={[
              'min-h-9 flex-1 rounded-full font-[family-name:var(--font-v2-arabic)] text-xs font-semibold',
              learnerSort === 'popular'
                ? 'bg-v2-primary text-white'
                : 'border border-[#D5DEDA] bg-white text-v2-ink',
            ].join(' ')}
          >
            الأكثر
          </button>
          <button
            type="button"
            onClick={() => setLearnerSort('new')}
            className={[
              'min-h-9 flex-1 rounded-full font-[family-name:var(--font-v2-arabic)] text-xs font-semibold',
              learnerSort === 'new'
                ? 'bg-v2-primary text-white'
                : 'border border-[#D5DEDA] bg-white text-v2-ink',
            ].join(' ')}
          >
            الجديد
          </button>
        </div>
      ) : null}

      {tab === 'work' ? (
        titleMatches(searchQ, 'Mãos à obra', 'الشغل', 'كلام الشغل') ||
        !searchQ.trim() ? (
          <WorkDeckTab dayOverride={dayOverride} />
        ) : (
          <EmptyHint text="مفيش نتيجة للبحث." />
        )
      ) : null}

      {showLevels ? (
        <LevelsTabPanel
          home={levelsHome}
          loading={levelsLoading}
          searchQ={searchQ}
          filteredDecks={levelsDecksFiltered}
          dayOverride={dayOverride}
          pathDeckRef={pathDeckRef}
          onPickLevel={pickStartingLevel}
        />
      ) : null}

      {showLessons ? (
        <section className="grid grid-cols-2 gap-3 pt-1">
          {situations.map((deck) => (
            <SituationTile
              key={deck.id}
              deck={deck}
              dayOverride={dayOverride}
              queueIds={queueIds}
            />
          ))}
        </section>
      ) : null}

      {showVerbs || showThemes || showLearners ? (
        <section className="grid grid-cols-2 gap-3 pt-1">
          {showVerbs
            ? verbs.map((v) => (
                <VerbTile key={v.id} verb={v} dayOverride={dayOverride} />
              ))
            : null}

          {showThemes
            ? microFiltered.map((s) => (
                <MicroSeriesTile
                  key={s.id ?? s.slug}
                  series={s}
                  dayOverride={dayOverride}
                />
              ))
            : null}

          {showThemes
            ? themesFiltered
                .filter(
                  (d) =>
                    !microSeries.some((s) => s.official_deck_id === d.id),
                )
                .map((d) => (
                  <PublicDeckTile
                    key={d.id}
                    deck={d}
                    href={cardsHref(
                      `/cards/deck/official:${d.id}`,
                      dayOverride,
                    )}
                    hideAdded
                  />
                ))
            : null}

          {showLearners
            ? learnersFiltered.map((d) => (
                <PublicDeckTile
                  key={d.id}
                  deck={d}
                  href={cardsHref(`/cards/deck/custom:${d.id}`, dayOverride)}
                />
              ))
            : null}
        </section>
      ) : null}

      {tab === 'lessons' && situations.length === 0 ? (
        <EmptyHint text="مفيش دروس مطابقة." />
      ) : null}
      {tab === 'verbs' && verbs.length === 0 ? (
        <EmptyHint text="لسه ما قابلتش أفعال." />
      ) : null}
      {tab === 'themes' &&
      microFiltered.length === 0 &&
      themesFiltered.length === 0 ? (
        <EmptyHint text="مفيش مواضيع رسمية لسه." />
      ) : null}
      {tab === 'learners' && learnersFiltered.length === 0 ? (
        <EmptyHint text="لسه مفيش مجموعات من المتعلمين." />
      ) : null}

      {/* Product extras below the Stitch composition */}
      {masteryLine ? (
        <p className="rounded-xl bg-[#D8F2EE] px-4 py-3 text-center font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-primary">
          {masteryLine}
        </p>
      ) : null}

      {listing.weakCount > 0 ? (
        <Link
          href={cardsHref('/cards/deck/weak', dayOverride)}
          className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-v2-action/40 bg-v2-action-tint px-4 py-3"
        >
          <p className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-action">
            اللي بتغلط فيه · {toArDigits(listing.weakCount)} كروت
          </p>
          <Icon name="arrow_back" size={20} className="text-v2-action" />
        </Link>
      ) : null}

      <Link
        href={cardsHref('/cards/create', dayOverride)}
        className={`flex min-h-11 items-center justify-between gap-3 rounded-xl border border-[#D5DEDA] bg-white px-4 py-3 ${TILE_SHADOW}`}
      >
        <p className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-primary">
          اعمل مجموعة
        </p>
        <Icon name="arrow_back" size={20} className="text-v2-primary" />
      </Link>

      <details
        className={`rounded-xl border border-[#D5DEDA] bg-white px-4 py-3 ${TILE_SHADOW}`}
      >
        <summary className="cursor-pointer font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-primary">
          اتخرّجت ✓ {toArDigits(listing.graduatedTotal)} كلمة وجملة
        </summary>
        <p className="mt-2 font-[family-name:var(--font-v2-arabic)] text-xs text-[#5F6B67]">
          بتفهم {toArDigits(listing.understood)} · بتقول{' '}
          {toArDigits(listing.said)}
        </p>
      </details>
    </main>
  );
}

function continueDeckHref(
  chip: CardsContinueChip,
  dayOverride: number | null,
) {
  // Studying continues skip the choice screen (§6.0); browse opens the gate.
  return cardsHref('/cards/review', dayOverride, {
    deck: chip.deck_ref,
    ...(chip.mode === 'study' ? { mode: 'study' as const } : {}),
  });
}

function ContinueStudyingBlock({
  pinned,
  chips,
  dayOverride,
}: {
  pinned: CardsContinueChip;
  chips: CardsContinueChip[];
  dayOverride: number | null;
}) {
  const progress =
    pinned.total > 0
      ? `${toArDigits(pinned.learned)} من ${toArDigits(pinned.total)}`
      : null;
  return (
    <section className="space-y-2">
      <Link
        href={continueDeckHref(pinned, dayOverride)}
        className={`flex items-center gap-3 rounded-2xl border border-[#D5DEDA] bg-white px-4 py-3 ${TILE_SHADOW} active:scale-[0.99]`}
      >
        <div className="min-w-0 flex-1">
          <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-[#5F6B67]">
            كمّل من حيث وقفت
          </p>
          <p className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-ink">
            {pinned.title_ar}
            {progress ? ` · ${progress}` : ''}
            {` · ${pinned.mode_label}`}
          </p>
        </div>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-v2-primary text-white">
          <Icon name="play_arrow" size={24} fill />
        </span>
      </Link>
      {chips.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {chips.map((chip) => (
            <Link
              key={chip.deck_ref}
              href={continueDeckHref(chip, dayOverride)}
              className="rounded-full border border-[#D5DEDA] bg-[#F2F5F4] px-3 py-1.5 font-[family-name:var(--font-v2-arabic)] text-xs font-semibold text-v2-ink"
            >
              {chip.title_ar}
            </Link>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function EmptyHint({ text }: { text: string }) {
  return (
    <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-[#5F6B67]">
      {text}
    </p>
  );
}

/** Tile footer: counts only — «درستها N من M» + thin bar (24 §2.5). */
function MasteryFooter({
  graduated,
  total,
}: {
  graduated: number;
  total: number;
}) {
  const width =
    total > 0
      ? Math.max(0, Math.min(100, Math.round((graduated / total) * 100)))
      : 0;
  return (
    <div className="space-y-1.5 pt-1">
      <div className="flex items-center justify-between text-[#5F6B67]">
        <span className="font-[family-name:var(--font-v2-arabic)] text-[10px] font-bold tracking-wide">
          {toArDigits(total)} كارت
        </span>
        <span className="font-[family-name:var(--font-v2-arabic)] text-[10px] font-bold text-v2-primary">
          درستها {toArDigits(graduated)} من {toArDigits(total)}
        </span>
      </div>
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-[#e5e9e8]"
        role="progressbar"
        aria-valuenow={graduated}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-label={`درستها ${toArDigits(graduated)} من ${toArDigits(total)}`}
      >
        <div
          className="h-full rounded-full bg-v2-primary transition-[width]"
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  );
}

function TileImage({ label }: { label?: string }) {
  return (
    <div className="flex h-32 w-full items-center justify-center overflow-hidden rounded-xl bg-[#e5e9e8]">
      {label ? (
        <span
          dir="ltr"
          className="px-2 text-center font-[family-name:var(--font-v2-target)] text-lg font-bold text-[#5F6B67]/70"
        >
          {label}
        </span>
      ) : (
        <Icon name="image" size={24} className="text-[#5F6B67]/50" />
      )}
    </div>
  );
}

function SituationTile({
  deck,
  dayOverride,
  queueIds,
}: {
  deck: SituationDeckSummary;
  dayOverride: number | null;
  queueIds: Set<string>;
}) {
  const todayCount = deck.item_ids.filter((id) => queueIds.has(id)).length;
  const titleTl = pickShorter(deck.title_tl, deck.situation_tl);
  const titleAr = pickShorter(deck.title_ar, deck.situation_eg);
  return (
    <Link
      href={cardsHref(
        `/cards/deck/${encodeURIComponent(deck.id)}`,
        dayOverride,
      )}
      className={`relative flex flex-col justify-between gap-3 rounded-2xl border border-[#D5DEDA] bg-white p-3.5 ${TILE_SHADOW} transition hover:border-v2-primary active:scale-[0.98]`}
    >
      {/* Day number from curriculum order (primary badge). */}
      <span className="absolute left-2 top-2 z-10 flex size-6 items-center justify-center rounded-full bg-v2-primary text-xs font-bold text-white shadow-sm">
        {toArDigits(deck.day)}
      </span>
      {todayCount > 0 ? (
        <span className="absolute right-2 top-2 z-10 rounded-full bg-[#F2F5F4] px-1.5 py-0.5 font-[family-name:var(--font-v2-arabic)] text-[10px] font-bold text-v2-primary">
          {toArDigits(todayCount)}
        </span>
      ) : null}
      <TileImage />
      <div className="space-y-0.5 text-center">
        <p className="font-[family-name:var(--font-v2-arabic)] text-[11px] font-semibold text-v2-primary">
          اليوم {toArDigits(deck.day)}
        </p>
        <h2
          dir="ltr"
          className="line-clamp-2 font-[family-name:var(--font-v2-target)] text-[14px] font-semibold leading-5 text-v2-ink"
        >
          {titleTl}
        </h2>
        <p className="line-clamp-1 font-[family-name:var(--font-v2-arabic)] text-[14px] leading-5 text-[#5F6B67]">
          {titleAr}
        </p>
      </div>
      <MasteryFooter graduated={deck.graduated} total={deck.total} />
    </Link>
  );
}

function VerbTile({
  verb,
  dayOverride,
}: {
  verb: VerbDeckSummary;
  dayOverride: number | null;
}) {
  const done = verb.graduated >= verb.total && verb.total > 0;
  return (
    <Link
      href={cardsHref(`/cards/deck/${encodeURIComponent(verb.id)}`, dayOverride)}
      className={`flex flex-col justify-between gap-3 rounded-2xl border border-[#D5DEDA] bg-white p-3.5 ${TILE_SHADOW} transition hover:border-v2-primary active:scale-[0.98]`}
    >
      <div className="flex h-20 w-full items-center justify-center rounded-xl bg-[#0D9488]">
        <span
          dir="ltr"
          className="font-[family-name:var(--font-v2-target)] text-xl font-bold tracking-tight text-white"
        >
          {verb.lemma}
        </span>
      </div>
      <div className="flex items-center justify-between gap-1">
        <span className="rounded-md bg-[#ffdbce]/70 px-2 py-0.5 font-[family-name:var(--font-v2-arabic)] text-[10px] font-bold text-[#773215]">
          أفعال
        </span>
        {done ? (
          <span className="rounded-full bg-[#78f6c7]/50 px-2 py-0.5 font-[family-name:var(--font-v2-arabic)] text-[10px] font-bold text-[#007153]">
            مكتمل
          </span>
        ) : verb.irregular ? (
          <span className="inline-flex items-center gap-0.5 font-[family-name:var(--font-v2-arabic)] text-[10px] font-bold text-v2-verb-irregular">
            <Icon name="bolt" size={20} />
            شاذ
          </span>
        ) : null}
      </div>
      <div className="space-y-0.5">
        <h2
          dir="ltr"
          className="text-right font-[family-name:var(--font-v2-target)] text-[14px] font-semibold text-v2-ink"
        >
          {verb.lemma}
        </h2>
        <p className="line-clamp-1 font-[family-name:var(--font-v2-arabic)] text-[14px] text-[#5F6B67]">
          {verb.meaning_ar}
        </p>
      </div>
      <MasteryFooter graduated={verb.graduated} total={verb.total} />
    </Link>
  );
}

function LevelsWeekSection({
  week,
  decks,
  total,
  learned,
  open,
  onToggle,
  deckHref,
  pathDeckRef,
  level,
  reviewableCount,
  dayOverride,
}: {
  week: number;
  decks: LevelsDeckRow[];
  total: number;
  learned: number;
  open: boolean;
  onToggle: () => void;
  deckHref: (deckRef: string) => string;
  pathDeckRef: RefObject<HTMLDivElement | null>;
  level: 'A1' | 'A2' | 'B1';
  reviewableCount: number | null;
  dayOverride: number | null;
}) {
  const weekDeckId = `week:${level}:${week}`;
  const count = reviewableCount ?? 0;
  const reviewHref = cardsHref('/cards/review', dayOverride, {
    deck: weekDeckId,
    mode: 'study',
  });
  const reviewNewHref = cardsHref('/cards/review', dayOverride, {
    deck: weekDeckId,
    mode: 'study',
    include_new: '1',
  });

  return (
    <section
      className="overflow-hidden rounded-2xl border border-[#D5DEDA] bg-white"
      data-levels-week={week}
    >
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-2 px-3.5 py-3 text-start"
        aria-expanded={open}
      >
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-[family-name:var(--font-v2-arabic)] text-sm font-bold text-v2-ink">
              الأسبوع {toArDigits(week)}
            </h3>
            <span className="rounded-md bg-v2-paper-deep px-2 py-0.5 font-[family-name:var(--font-v2-arabic)] text-[11px] font-semibold text-v2-ink-muted">
              {toArDigits(decks.length)} ديكات
            </span>
          </div>
          <p className="font-[family-name:var(--font-v2-arabic)] text-[11px] text-v2-ink-muted">
            درستها {toArDigits(learned)} من {toArDigits(total)}
          </p>
          <WeekProgressBar
            total={total}
            studied={learned}
            mastered={0}
          />
        </div>
        <Icon
          name={open ? 'expand_less' : 'expand_more'}
          size={24}
          variant="outlined"
          className="shrink-0 text-v2-ink-muted"
        />
      </button>
      {open ? (
        <div className="space-y-3 border-t border-[#D5DEDA] px-3 pb-3 pt-3">
          <div className="grid grid-cols-2 gap-3">
            {decks.map((deck) => (
              <LevelsDeckTile
                key={deck.key}
                deck={deck}
                href={deckHref(deck.deck_ref)}
                tileRef={deck.is_current ? pathDeckRef : undefined}
              />
            ))}
          </div>
          {count > 0 ? (
            <Link
              href={reviewHref}
              className="flex w-full items-center justify-center rounded-xl bg-v2-primary px-3 py-3 font-[family-name:var(--font-v2-arabic)] text-sm font-bold text-white"
            >
              راجع كروت الأسبوع {toArDigits(week)} · {toArDigits(count)} كارت
            </Link>
          ) : (
            <div className="space-y-2 rounded-xl bg-v2-paper-deep px-3 py-3 text-center">
              <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
                مفيش حاجة تتراجع في الأسبوع ده دلوقتي
              </p>
              <Link
                href={reviewNewHref}
                className="inline-flex font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-primary"
              >
                ضيف كروت جديدة
              </Link>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

function LevelsTabPanel({
  home,
  loading,
  searchQ,
  filteredDecks,
  dayOverride,
  pathDeckRef,
  onPickLevel,
}: {
  home: LevelsTabHome | null;
  loading: boolean;
  searchQ: string;
  filteredDecks: LevelsDeckRow[];
  dayOverride: number | null;
  pathDeckRef: RefObject<HTMLDivElement | null>;
  onPickLevel: (level: 'A1' | 'A2' | 'B1') => void;
}) {
  const deckHref = (deckRef: string) =>
    cardsHref('/cards/review', dayOverride, { deck: deckRef });
  const searching = Boolean(searchQ.trim());
  const chunks = searching ? [] : chunkLevelsDecks(filteredDecks, 6);
  /** Weeks the learner collapsed — all others stay open by default. */
  const [closedWeeks, setClosedWeeks] = useState<Set<number>>(() => new Set());
  const [weekCounts, setWeekCounts] = useState<Record<string, number>>({});
  const levelBand = (home?.level ?? home?.starting_level ?? 'A1') as
    | 'A1'
    | 'A2'
    | 'B1';

  useEffect(() => {
    if (!home || home.empty || home.needs_starting_level || searching) return;
    let cancelled = false;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    void fetch(
      `/api/v2/levels/week-session?counts=1&level=${encodeURIComponent(levelBand)}`,
      { headers: { 'x-timezone': tz } },
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { weeks?: Record<string, number> } | null) => {
        if (!cancelled && data?.weeks) setWeekCounts(data.weeks);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [home, levelBand, searching]);

  if (loading) return <EmptyHint text="بنحمّل المستويات…" />;
  if (!home || home.empty) {
    return (
      <EmptyHint text="مفيش مجموعات مستويات. شغّل npm run v2:import-vocab-levels" />
    );
  }

  if (home.needs_starting_level) {
    return (
      <section className="space-y-3 rounded-2xl border border-[#D5DEDA] bg-white p-4">
        <p className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-ink">
          أبدأ من فين؟
        </p>
        <div className="flex flex-wrap gap-2">
          {(['A1', 'A2', 'B1'] as const).map((lv) => (
            <button
              key={lv}
              type="button"
              onClick={() => onPickLevel(lv)}
              className="min-h-11 flex-1 rounded-xl bg-v2-primary px-3 font-[family-name:var(--font-v2-target)] text-sm font-bold text-white"
            >
              {lv}
            </button>
          ))}
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-4 pt-1">
      <header className="space-y-1.5 rounded-2xl border border-[#D5DEDA] bg-white p-4">
        <p className="font-[family-name:var(--font-v2-target)] text-sm font-bold text-v2-primary">
          {home.starting_level}
          {home.path_topic_title ? ` · ${home.path_topic_title}` : ''}
          {home.path_deck_title ? ` · ${home.path_deck_title}` : ''}
        </p>
        <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink">
          بتقولها {toArDigits(home.say_count)} · بتفهمها{' '}
          {toArDigits(home.understand_count)}
        </p>
        <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-[#5F6B67]">
          {home.pace_line}
        </p>
      </header>

      {filteredDecks.length === 0 ? (
        <EmptyHint
          text={searching ? 'مفيش نتيجة للبحث.' : 'مفيش مجموعات في المستوى ده.'}
        />
      ) : searching ? (
        <section className="grid grid-cols-2 gap-3">
          {filteredDecks.map((deck) => (
            <LevelsDeckTile
              key={deck.key}
              deck={deck}
              href={deckHref(deck.deck_ref)}
              tileRef={deck.is_current ? pathDeckRef : undefined}
            />
          ))}
        </section>
      ) : (
        <div className="flex flex-col gap-3" data-levels-weeks="1">
          {chunks.map((chunk) => (
            <LevelsWeekSection
              key={chunk.week}
              week={chunk.week}
              decks={chunk.decks}
              total={chunk.total}
              learned={chunk.learned}
              open={!closedWeeks.has(chunk.week)}
              onToggle={() =>
                setClosedWeeks((prev) => {
                  const next = new Set(prev);
                  if (next.has(chunk.week)) next.delete(chunk.week);
                  else next.add(chunk.week);
                  return next;
                })
              }
              deckHref={deckHref}
              pathDeckRef={pathDeckRef}
              level={levelBand}
              reviewableCount={
                weekCounts[String(chunk.week)] != null
                  ? weekCounts[String(chunk.week)]!
                  : null
              }
              dayOverride={dayOverride}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function LevelsDeckTile({
  deck,
  href,
  tileRef,
}: {
  deck: LevelsDeckRow;
  href: string;
  tileRef?: RefObject<HTMLDivElement | null>;
}) {
  const studied = deck.learned > 0 || Boolean(deck.image_url);
  const unstudiedGreen = !deck.image_url && !studied;

  if (unstudiedGreen) {
    return (
      <div ref={tileRef}>
        <Link
          href={href}
          className={`relative flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-2xl bg-[#0D9488] p-4 ${TILE_SHADOW} transition active:scale-[0.98]`}
        >
          <span className="absolute left-2 top-2 rounded-md bg-white/20 px-1.5 py-0.5 font-[family-name:var(--font-v2-target)] text-[10px] font-bold text-white">
            {deck.level}
          </span>
          {deck.locked ? (
            <Icon
              name="lock"
              size={20}
              className="absolute right-2 top-2 text-white/80"
            />
          ) : null}
          <h2
            dir="ltr"
            className="line-clamp-3 px-1 text-center font-[family-name:var(--font-v2-target)] text-[22px] font-bold leading-7 text-white"
          >
            {deck.title_tl}
          </h2>
          <p className="line-clamp-1 font-[family-name:var(--font-v2-arabic)] text-[12px] leading-4 text-white/80">
            {deck.title_ar}
          </p>
        </Link>
      </div>
    );
  }

  return (
    <div ref={tileRef}>
      <Link
        href={href}
        className={`relative flex flex-col justify-between gap-3 rounded-2xl border p-3.5 ${TILE_SHADOW} transition hover:border-v2-primary active:scale-[0.98] ${
          deck.is_current
            ? 'border-v2-primary bg-[#D8F2EE]'
            : 'border-[#D5DEDA] bg-white'
        }`}
      >
        <span className="absolute left-2 top-2 z-10 rounded-md bg-[#F2F5F4] px-1.5 py-0.5 font-[family-name:var(--font-v2-target)] text-[10px] font-bold text-v2-primary">
          {deck.level}
        </span>
        {deck.locked ? (
          <Icon
            name="lock"
            size={20}
            className="absolute right-2 top-2 z-10 text-[#5F6B67]"
          />
        ) : null}
        {deck.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={deck.image_url}
            alt=""
            className="h-32 w-full rounded-xl object-cover"
          />
        ) : (
          <TileImage label={deck.level} />
        )}
        <div className="space-y-0.5 text-center">
          <h2
            dir="ltr"
            className="line-clamp-2 font-[family-name:var(--font-v2-target)] text-[14px] font-semibold leading-5 text-v2-ink"
          >
            {deck.title_tl}
          </h2>
          <p className="line-clamp-1 font-[family-name:var(--font-v2-arabic)] text-[12px] leading-4 text-[#5F6B67]">
            {deck.title_ar}
          </p>
        </div>
        <MasteryFooter graduated={deck.learned} total={deck.total} />
      </Link>
    </div>
  );
}

function PublicDeckTile({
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
      className={`flex flex-col justify-between gap-3 rounded-2xl border border-[#D5DEDA] bg-white p-3.5 ${TILE_SHADOW} transition hover:border-v2-primary active:scale-[0.98]`}
    >
      <div className="flex h-32 w-full items-center justify-center rounded-xl bg-[#0D9488]">
        <span
          dir="ltr"
          className="line-clamp-3 px-2 text-center font-[family-name:var(--font-v2-target)] text-lg font-bold text-white"
        >
          {deck.title_tl}
        </span>
      </div>
      <div className="space-y-0.5 text-center">
        <h2
          dir="ltr"
          className="line-clamp-2 font-[family-name:var(--font-v2-target)] text-[14px] font-semibold text-v2-ink"
        >
          {deck.title_tl}
        </h2>
        <p className="line-clamp-1 font-[family-name:var(--font-v2-arabic)] text-[14px] text-[#5F6B67]">
          {deck.title_ar}
        </p>
      </div>
      <p className="font-[family-name:var(--font-v2-arabic)] text-[10px] font-bold text-[#5F6B67]">
        {toArDigits(deck.word_count)} كارت
        {hideAdded ? null : ` · ضافوه ${toArDigits(deck.added_count)}`}
      </p>
    </Link>
  );
}

function MicroSeriesTile({
  series,
  dayOverride,
}: {
  series: MicroSeries;
  dayOverride: number | null;
}) {
  return (
    <article
      className={`flex flex-col justify-between gap-3 rounded-2xl border border-[#D5DEDA] bg-white p-3.5 ${TILE_SHADOW}`}
    >
      <div className="flex h-32 w-full items-center justify-center rounded-xl bg-[#0D9488]/85">
        <span
          dir="ltr"
          className="line-clamp-3 px-2 text-center font-[family-name:var(--font-v2-target)] text-base font-bold text-white"
        >
          {series.title_tl}
        </span>
      </div>
      <div className="space-y-0.5 text-center">
        <p className="line-clamp-1 font-[family-name:var(--font-v2-arabic)] text-[14px] font-semibold text-v2-ink">
          {series.title_ar}
        </p>
      </div>
      <MasteryFooter
        graduated={series.finished_count}
        total={series.clip_count}
      />
      <div className="flex gap-2">
        <Link
          href={`/micro/${series.slug}`}
          className="flex-1 rounded-lg bg-v2-primary py-2 text-center font-[family-name:var(--font-v2-arabic)] text-xs font-semibold text-white"
        >
          اتفرج
        </Link>
        {series.official_deck_id ? (
          <Link
            href={cardsHref(
              `/cards/deck/official:${series.official_deck_id}`,
              dayOverride,
            )}
            className="flex-1 rounded-lg bg-[#e5e9e8] py-2 text-center font-[family-name:var(--font-v2-arabic)] text-xs font-semibold text-v2-ink"
          >
            راجع
          </Link>
        ) : (
          <span className="flex-1 rounded-lg bg-[#e5e9e8]/50 py-2 text-center font-[family-name:var(--font-v2-arabic)] text-xs text-[#5F6B67]">
            راجع
          </span>
        )}
      </div>
    </article>
  );
}
