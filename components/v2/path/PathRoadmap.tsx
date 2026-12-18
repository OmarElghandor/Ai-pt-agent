'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/v2/Icon';
import { DailyMicroCard } from '@/components/v2/micro/DailyMicroCard';
import type { PathDayRow } from '@/lib/v2/path';
import type { LearnerPathDay } from '@/lib/v2/progress/learnerPath';
import { pathTileStatus } from '@/lib/v2/progress/pathTileStatus';

type NodeStatus = 'done' | 'current' | 'available' | 'locked' | 'bakra';

type PathRoadDay = PathDayRow &
  Partial<
    Pick<
      LearnerPathDay,
      | 'learner_status'
      | 'bakra'
      | 'practised'
      | 'steps_done'
      | 'steps_total'
    >
  >;

export type CurrentDayStepsProp = {
  done: number;
  total: number;
  next_step: { id: string; title: string; href: string | null } | null;
  last_done_step: { id: string; title: string; href: string | null } | null;
  started: boolean;
  practised: boolean;
  total_minutes: number;
  first_step_href: string | null;
  practice_href: string | null;
  day_map_href: string;
  completed: boolean;
};

const DAY_ICONS = [
  'waving_hand',
  'local_cafe',
  'local_grocery_store',
  'tram',
  'restaurant',
  'signpost',
  'flag',
  'trophy',
] as const;

const EASTERN = '٠١٢٣٤٥٦٧٨٩';

function toEastern(n: number): string {
  return String(n)
    .split('')
    .map((c) => EASTERN[Number(c)] ?? c)
    .join('');
}

function lessonChatHref(dayMapHref: string): string {
  return `${dayMapHref}/chat`;
}

function heroCta(steps: CurrentDayStepsProp | null, bakra: boolean): {
  label: string;
  href: string | null;
  disabled: boolean;
} {
  if (bakra) {
    return { label: 'مراجعة النهارده', href: '/review', disabled: false };
  }
  if (!steps) {
    return { label: 'يلا نبدأ', href: null, disabled: true };
  }
  const chatHref = lessonChatHref(steps.day_map_href);
  if (steps.completed) {
    return {
      label: 'راجع الدرس',
      href: chatHref,
      disabled: false,
    };
  }
  if (!steps.started) {
    return {
      label: 'يلا نبدأ',
      href: chatHref,
      disabled: false,
    };
  }
  if (steps.next_step) {
    return {
      label: `كمّل: ${steps.next_step.title}`,
      href: chatHref,
      disabled: false,
    };
  }
  return {
    label: 'راجع الدرس',
    href: chatHref,
    disabled: false,
  };
}

export function PathRoadmap({
  week,
  days,
  allDays,
  currentDay: ssrCurrentDay,
  coverUrl = null,
  deckLeft = null,
  deckTotal = null,
  currentDaySteps = null,
  suggestion = null,
  masteryLine = null,
  hideCoachDailyReview = false,
  weekReviewHref = null,
  showRoadMap = true,
}: {
  week: number;
  /** Days for the initial week (or full catalog if allDays omitted). */
  days: PathRoadDay[];
  /** Full path catalog for week ← / → navigation (groups of ~7 days). */
  allDays?: PathRoadDay[];
  currentDay: number | null;
  coverUrl?: string | null;
  deckLeft?: number | null;
  deckTotal?: number | null;
  currentDaySteps?: CurrentDayStepsProp | null;
  suggestion?: { kind: string; text: string } | null;
  masteryLine?: string | null;
  /** When true, hide coach «مراجعة النهارده» (weekly review replaces it today). */
  hideCoachDailyReview?: boolean;
  /** Optional href for «مراجعة الأسبوع» chip when daily is hidden. */
  weekReviewHref?: string | null;
  /** When false, keep hero + quick strips only (weeks list replaces the map). */
  showRoadMap?: boolean;
}) {
  const catalog = allDays?.length ? allDays : days;
  const weekList = useMemo(() => {
    const set = new Set(catalog.map((d) => d.week));
    return [...set].sort((a, b) => a - b);
  }, [catalog]);

  const [viewWeek, setViewWeek] = useState(week);
  const weekIndex = weekList.indexOf(viewWeek);
  const canGoPrev = weekIndex > 0;
  const canGoNext = weekIndex >= 0 && weekIndex < weekList.length - 1;

  const mapDays = useMemo(
    () =>
      catalog
        .filter((d) => d.week === viewWeek)
        .sort((a, b) => (a.seq ?? a.day) - (b.seq ?? b.day)),
    [catalog, viewWeek],
  );

  const nodes = useMemo(() => {
    return mapDays.map((row) => {
      // Server status only — sessionStorage must never mark a day done (13 §5).
      const status = pathTileStatus(
        {
          learner_status: row.learner_status ?? 'locked',
          bakra: Boolean(row.bakra),
          href: row.href,
          status: row.status,
        },
        { isCurrent: row.day === ssrCurrentDay },
      );
      return { row, status };
    });
  }, [mapDays, ssrCurrentDay]);

  const current =
    catalog.find((d) => d.day === ssrCurrentDay) ??
    nodes.find((n) => n.status === 'current')?.row ??
    null;

  const focusDay =
    viewWeek === week
      ? (nodes.find((n) => n.status === 'current')?.row.day ??
        nodes.find(
          (n) => n.status === 'bakra' && n.row.day === ssrCurrentDay,
        )?.row.day ??
        current?.day ??
        null)
      : null;

  const focusRef = useRef<HTMLElement | null>(null);
  const mapSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (focusDay == null) return;
    const id = requestAnimationFrame(() => {
      const el = focusRef.current;
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(id);
  }, [focusDay]);

  useEffect(() => {
    if (viewWeek === week) return;
    const id = requestAnimationFrame(() => {
      mapSectionRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(id);
  }, [viewWeek, week]);

  const doneCount = nodes.filter((n) => n.status === 'done').length;
  const currentIndexInWeek =
    ssrCurrentDay != null
      ? mapDays.findIndex((d) => d.day === ssrCurrentDay) + 1
      : 0;
  const currentIndex =
    currentIndexInWeek > 0 ? currentIndexInWeek : Math.max(1, doneCount);

  const mapDayStart = mapDays[0]?.day ?? null;
  const mapDayEnd = mapDays[mapDays.length - 1]?.day ?? null;

  const bakra = Boolean(current?.bakra || current?.learner_status === 'scheduled');
  const restDay = Boolean(current?.is_light || current?.is_story);
  const cta = heroCta(currentDaySteps, bakra);
  const stationsDone = currentDaySteps?.done ?? 0;
  const stationsTotal = currentDaySteps?.total ?? 0;

  const cardsLabel =
    deckTotal != null && deckTotal > 0
      ? deckLeft === 0
        ? 'خلصت النهارده'
        : `${deckLeft ?? deckTotal} بطاقة جاهزة`
      : 'مراجعة سريعة';

  const roadHeight = Math.max(520, mapDays.length * 110 + 80);

  function goPrevWeek() {
    if (!canGoPrev) return;
    setViewWeek(weekList[weekIndex - 1]!);
  }

  function goNextWeek() {
    if (!canGoNext) return;
    setViewWeek(weekList[weekIndex + 1]!);
  }

  return (
    <div className="relative flex min-w-0 w-full flex-col overflow-x-clip">
      <div
        aria-hidden
        className="pointer-events-none absolute -start-1/4 top-0 size-80 rounded-full bg-v2-primary-fixed/30 blur-3xl"
        style={{ opacity: 0.15 }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -end-1/4 top-1/3 size-80 rounded-full bg-v2-secondary-fixed/25 blur-3xl"
        style={{ opacity: 0.12 }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute bottom-1/4 start-0 size-72 rounded-full bg-v2-primary-tint/40 blur-3xl"
        style={{ opacity: 0.1 }}
      />

      <div className="relative z-10 flex flex-col gap-2">
        {current ? (
          <section className="pt-4">
            <div className="overflow-hidden rounded-2xl border border-v2-line/50 bg-v2-card shadow-sm transition-shadow hover:shadow-md">
              <div className="relative h-44 w-full overflow-hidden bg-v2-primary-tint">
                {coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={coverUrl}
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-500"
                  />
                ) : (
                  <div className="absolute inset-0 bg-gradient-to-br from-v2-primary-fixed via-v2-primary-tint to-v2-action-tint" />
                )}
                <div className="absolute inset-0 flex items-end bg-gradient-to-t from-v2-hero-scrim/80 via-transparent to-transparent p-4">
                  <span className="rounded-full bg-v2-primary px-2.5 py-0.5 font-[family-name:var(--font-v2-arabic)] text-[11px] font-bold text-white shadow-sm">
                    مستوى A1
                  </span>
                </div>
              </div>
              <div className="flex flex-col gap-3 p-4">
                <div>
                  <span className="font-[family-name:var(--font-v2-arabic)] text-xs font-medium text-v2-success">
                    متابعة التعلم الحالي
                  </span>
                  <h2 className="mt-0.5 font-[family-name:var(--font-v2-arabic)] text-lg font-bold tracking-tight text-v2-ink">
                    {restDay ? (
                      <span className="block font-[family-name:var(--font-v2-arabic)]">
                        يوم راحة 🌿
                      </span>
                    ) : (
                      <span
                        className="block max-w-full break-words font-[family-name:var(--font-v2-target)] font-semibold line-clamp-2"
                        dir="ltr"
                      >
                        Dia {current.seq ?? current.day}:{' '}
                        {current.situation_tl ?? current.title_tl}
                      </span>
                    )}
                  </h2>
                  <p className="mt-1 font-[family-name:var(--font-v2-arabic)] text-xs leading-relaxed text-v2-ink-muted">
                    {restDay
                      ? 'قصة الأسبوع ومراجعة الأسبوع اختياريين — مفيش كلمات جديدة'
                      : current.situation_eg || current.title_ar}
                  </p>
                </div>

                {restDay ? (
                  <div className="flex flex-col gap-2 pt-1">
                    {weekReviewHref ? (
                      <Link
                        href={weekReviewHref}
                        className="flex h-10 w-full items-center justify-center rounded-xl bg-v2-primary px-5 text-sm font-semibold text-white"
                      >
                        <span className="font-[family-name:var(--font-v2-arabic)]">
                          مراجعة الأسبوع
                        </span>
                      </Link>
                    ) : null}
                    {current.is_story ? (
                      <Link
                        href={`/day/${current.day}/chat`}
                        className="flex h-10 w-full items-center justify-center rounded-xl border border-v2-line bg-v2-card px-5 text-sm font-semibold text-v2-ink"
                      >
                        <span className="font-[family-name:var(--font-v2-arabic)]">
                          قصة الأسبوع
                        </span>
                      </Link>
                    ) : null}
                  </div>
                ) : null}

                {!restDay && stationsTotal > 0 ? (
                  <div className="flex flex-col gap-2">
                    <p className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-ink">
                      {stationsDone === 0
                        ? `${toEastern(stationsTotal)} محطات · حوالي ${toEastern(currentDaySteps?.total_minutes ?? 0)} دقيقة`
                        : `${toEastern(stationsDone)} من ${toEastern(stationsTotal)} محطات`}
                    </p>
                    <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full">
                      {Array.from({ length: stationsTotal }, (_, i) => (
                        <div
                          key={i}
                          className={[
                            'h-full flex-1 first:rounded-s-full last:rounded-e-full',
                            i < stationsDone
                              ? 'bg-v2-primary'
                              : 'bg-v2-primary-tint',
                          ].join(' ')}
                        />
                      ))}
                    </div>
                  </div>
                ) : null}

                {!restDay &&
                currentDaySteps?.started &&
                !currentDaySteps.completed &&
                currentDaySteps.last_done_step ? (
                  <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
                    وقفت عند: {currentDaySteps.last_done_step.title}
                  </p>
                ) : null}

                {!restDay ? (
                  <div className="flex flex-col gap-2 pt-1">
                    {cta.disabled || !cta.href ? (
                      <button
                        type="button"
                        disabled
                        className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-v2-paper-deep px-5 text-sm font-semibold text-v2-sand"
                      >
                        <span className="font-[family-name:var(--font-v2-arabic)]">
                          {cta.label}
                        </span>
                      </button>
                    ) : (
                      <Link
                        href={cta.href}
                        className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-v2-primary px-5 text-sm font-semibold text-white shadow-sm transition-colors active:scale-95 hover:bg-v2-primary-strong"
                      >
                        <span className="font-[family-name:var(--font-v2-arabic)]">
                          {cta.label}
                        </span>
                        <Icon name="play_arrow" size={20} variant="outlined" fill />
                      </Link>
                    )}
                    {bakra && suggestion?.text ? (
                      <p className="font-[family-name:var(--font-v2-arabic)] text-xs leading-relaxed text-v2-ink-muted">
                        {suggestion.text}
                      </p>
                    ) : null}
                    <Link
                      href={
                        currentDaySteps?.day_map_href ??
                        `/day/${current.day}`
                      }
                      className="text-center font-[family-name:var(--font-v2-arabic)] text-xs font-semibold text-v2-primary hover:underline"
                    >
                      شوف كل المحطات
                    </Link>
                  </div>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}

        <DailyMicroCard />

        <section className="py-2">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-[family-name:var(--font-v2-arabic)] text-sm font-bold text-v2-ink">
              تمارين سريعة ومراجعة
            </h3>
            <Link
              href="/cards"
              className="font-[family-name:var(--font-v2-arabic)] text-xs font-semibold text-v2-primary hover:underline"
            >
              الكل
            </Link>
          </div>
          {masteryLine ? (
            <p className="mb-2 rounded-v2-row bg-v2-primary-tint px-3 py-2 font-[family-name:var(--font-v2-arabic)] text-xs font-semibold text-v2-primary">
              {masteryLine}
            </p>
          ) : null}
          <div className="flex min-w-0 w-full gap-2.5 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {hideCoachDailyReview ? (
              weekReviewHref ? (
                <Link
                  href={weekReviewHref}
                  className="flex shrink-0 items-center gap-2 rounded-xl border border-v2-line/40 bg-v2-primary-tint px-3.5 py-2 transition-colors hover:bg-v2-paper-deep"
                >
                  <span className="flex size-7 items-center justify-center rounded-lg bg-v2-card text-sm shadow-sm">
                    ↻
                  </span>
                  <div>
                    <p className="font-[family-name:var(--font-v2-arabic)] text-xs font-bold text-v2-ink">
                      مراجعة الأسبوع
                    </p>
                    <p className="font-[family-name:var(--font-v2-arabic)] text-[10px] text-v2-ink-muted">
                      بدل مراجعة النهارده
                    </p>
                  </div>
                </Link>
              ) : null
            ) : (
              <Link
                href="/review"
                className="flex shrink-0 items-center gap-2 rounded-xl border border-v2-line/40 bg-v2-primary-tint px-3.5 py-2 transition-colors hover:bg-v2-paper-deep"
              >
                <span className="flex size-7 items-center justify-center rounded-lg bg-v2-card text-sm shadow-sm">
                  ↻
                </span>
                <div>
                  <p className="font-[family-name:var(--font-v2-arabic)] text-xs font-bold text-v2-ink">
                    مراجعة النهارده
                  </p>
                  <p className="font-[family-name:var(--font-v2-arabic)] text-[10px] text-v2-ink-muted">
                    أولوية النهارده
                  </p>
                </div>
              </Link>
            )}
            <Link
              href="/cards"
              className="flex shrink-0 items-center gap-2 rounded-xl border border-v2-line/40 bg-v2-primary-tint px-3.5 py-2 transition-colors hover:bg-v2-paper-deep"
            >
              <span className="flex size-7 items-center justify-center rounded-lg bg-v2-card text-sm shadow-sm">
                🗂️
              </span>
              <div>
                <p className="font-[family-name:var(--font-v2-arabic)] text-xs font-bold text-v2-ink">
                  كروت المراجعة
                </p>
                <p className="font-[family-name:var(--font-v2-arabic)] text-[10px] text-v2-ink-muted">
                  {cardsLabel}
                </p>
              </div>
            </Link>
            <Link
              href="/talk"
              className="flex shrink-0 items-center gap-2 rounded-xl border border-v2-line/40 bg-v2-primary-tint px-3.5 py-2 transition-colors hover:bg-v2-paper-deep"
            >
              <span className="flex size-7 items-center justify-center rounded-lg bg-v2-card text-sm shadow-sm">
                🎙️
              </span>
              <div>
                <p className="font-[family-name:var(--font-v2-arabic)] text-xs font-bold text-v2-ink">
                  حوار صوتي محاكي
                </p>
                <p className="font-[family-name:var(--font-v2-arabic)] text-[10px] text-v2-ink-muted">
                  تمارين النطق المباشر
                </p>
              </div>
            </Link>
            <Link
              href="/topics"
              className="flex shrink-0 items-center gap-2 rounded-xl border border-v2-line/40 bg-v2-primary-tint px-3.5 py-2 transition-colors hover:bg-v2-paper-deep"
            >
              <span className="flex size-7 items-center justify-center rounded-lg bg-v2-card text-sm shadow-sm">
                ⚡
              </span>
              <div>
                <p className="font-[family-name:var(--font-v2-arabic)] text-xs font-bold text-v2-ink">
                  تحدي المفردات
                </p>
                <p className="font-[family-name:var(--font-v2-arabic)] text-[10px] text-v2-ink-muted">
                  دقيقة واحدة سريعة
                </p>
              </div>
            </Link>
          </div>
        </section>

        <section className="py-2">
          <div className="relative flex items-start gap-3 overflow-hidden rounded-2xl border border-v2-line bg-v2-card p-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <div className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-v2-primary/10 text-v2-primary">
              <Icon name="lightbulb" size={24} variant="outlined" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-[family-name:var(--font-v2-arabic)] text-[11px] font-bold uppercase tracking-wider text-v2-success">
                  نصيحة لشبونة الثقافية
                </span>
                <span className="size-1 rounded-full bg-v2-sand" />
                <span className="font-[family-name:var(--font-v2-target)] text-[11px] text-v2-ink-muted">
                  Dica Cultural
                </span>
              </div>
              <p className="font-[family-name:var(--font-v2-arabic)] text-xs leading-relaxed text-v2-ink">
                عند دخول المقهى أو السوبرماركت في البرتغال، ابدأ دائماً بـ{' '}
                <span
                  className="inline-block font-[family-name:var(--font-v2-target)] font-semibold text-v2-primary"
                  dir="ltr"
                >
                  &quot;Bom dia&quot;
                </span>{' '}
                أو{' '}
                <span
                  className="inline-block font-[family-name:var(--font-v2-target)] font-semibold text-v2-primary"
                  dir="ltr"
                >
                  &quot;Boa tarde&quot;
                </span>{' '}
                قبل طلب أي شيء. يُعد ذلك أساسياً في اللباقة اليومية.
              </p>
            </div>
          </div>
        </section>

        {showRoadMap ? (
        <section ref={mapSectionRef} className="pt-4 pb-2">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h3 className="font-[family-name:var(--font-v2-arabic)] text-base font-bold text-v2-ink">
                خريطة مسار التعلم
              </h3>
              <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
                الوحدة {toEastern(viewWeek)}
                {mapDayStart != null && mapDayEnd != null
                  ? ` · أيام ${toEastern(mapDayStart)}–${toEastern(mapDayEnd)}`
                  : null}
              </p>
            </div>
            <span className="shrink-0 rounded-lg border border-v2-line bg-v2-card px-2.5 py-1 font-[family-name:var(--font-v2-arabic)] text-xs font-semibold text-v2-primary">
              محطة {toEastern(Math.max(1, currentIndex))} من{' '}
              {toEastern(mapDays.length)}
            </span>
          </div>

          <div className="mb-3 flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={goPrevWeek}
              disabled={!canGoPrev}
              aria-label="الأسبوع السابق — ٧ أيام قبل كده"
              className={[
                'flex size-11 items-center justify-center rounded-full border shadow-sm transition-colors',
                canGoPrev
                  ? 'border-v2-line bg-v2-card text-v2-primary hover:bg-v2-primary-tint active:scale-95'
                  : 'cursor-not-allowed border-v2-line/40 bg-v2-paper-deep text-v2-sand',
              ].join(' ')}
            >
              <Icon name="keyboard_arrow_up" size={32} variant="outlined" />
            </button>
            {canGoPrev ? (
              <p className="font-[family-name:var(--font-v2-arabic)] text-[11px] text-v2-ink-muted">
                الوحدة {toEastern(weekList[weekIndex - 1]!)} · ٧ أيام قبل كده
              </p>
            ) : null}
          </div>

          <div className="relative flex w-full flex-col items-center py-6">
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full stroke-current"
              fill="none"
              viewBox={`0 0 340 ${roadHeight}`}
              preserveAspectRatio="none"
              aria-hidden
            >
              <path
                d={serpentinePath(roadHeight)}
                stroke="var(--color-v2-paper-deep)"
                strokeLinecap="round"
                strokeWidth="12"
              />
              <path
                d={serpentinePath(roadHeight)}
                opacity="0.6"
                stroke="var(--color-v2-primary-strong)"
                strokeDasharray="6 6"
                strokeLinecap="round"
                strokeWidth="3"
              />
            </svg>

            <div className="relative z-10 flex w-full flex-col gap-12">
              {nodes.map(({ row, status }, index) => {
                const onStart = index % 2 === 0;
                const icon = DAY_ICONS[index % DAY_ICONS.length];
                const isCurrent = status === 'current';
                const isLocked = status === 'locked' || status === 'bakra';
                const isDone = status === 'done';
                const isBakra = status === 'bakra';
                const isCheckpoint =
                  row.is_test ||
                  (row.is_story && index === mapDays.length - 1) ||
                  index === mapDays.length - 1;
                const showStepsFrac =
                  row.learner_status === 'in_progress' &&
                  typeof row.steps_done === 'number' &&
                  typeof row.steps_total === 'number' &&
                  row.steps_total > 0;

                const setFocusRef =
                  row.day === focusDay
                    ? (el: HTMLElement | null) => {
                        focusRef.current = el;
                      }
                    : undefined;

                if (isCheckpoint && isLocked && index === mapDays.length - 1) {
                  const trophy = (
                    <div className="flex flex-col items-center gap-1.5 text-center">
                      <div className="flex size-14 items-center justify-center rounded-full border-2 border-dashed border-v2-sand/50 bg-v2-paper-deep text-v2-sand shadow-sm">
                        <Icon name="trophy" size={24} variant="outlined" />
                      </div>
                      <p className="font-[family-name:var(--font-v2-arabic)] text-xs font-bold text-v2-ink">
                        {row.is_test
                          ? `اختبار نهاية الوحدة ${week}`
                          : row.title_ar}
                      </p>
                      <p className="font-[family-name:var(--font-v2-arabic)] text-[10px] text-v2-sand">
                        {isBakra ? 'بكرة' : row.situation_eg || row.title_tl}
                      </p>
                    </div>
                  );
                  const trophyClass =
                    'flex items-center justify-center pt-2 opacity-70';
                  if (row.href) {
                    return (
                      <Link
                        key={row.day}
                        href={row.href}
                        ref={setFocusRef}
                        className={trophyClass}
                      >
                        {trophy}
                      </Link>
                    );
                  }
                  return (
                    <div
                      key={row.day}
                      ref={setFocusRef}
                      className={trophyClass}
                    >
                      {trophy}
                    </div>
                  );
                }

                const tile = (
                  <div
                    className={[
                      'flex items-center gap-3',
                      onStart ? '' : 'flex-row-reverse',
                    ].join(' ')}
                  >
                    <div className="relative flex items-center justify-center">
                      {isCurrent ? (
                        <div className="v2-beacon-pulse absolute size-20 rounded-full bg-v2-secondary-fixed" />
                      ) : null}
                      <div
                        className={[
                          'relative z-10 flex items-center justify-center border-2 border-v2-card shadow-md transition-transform group-hover:scale-105',
                          isCurrent
                            ? 'size-16 flex-col rounded-2xl bg-v2-primary text-white'
                            : isDone
                              ? 'size-14 rounded-2xl bg-v2-success text-white'
                              : 'size-12 rounded-2xl border border-v2-line/50 bg-v2-paper-deep text-v2-sand shadow-sm',
                        ].join(' ')}
                      >
                        <Icon
                          name={isDone ? 'check' : isLocked ? 'lock' : icon}
                          size={isCurrent ? 24 : 20}
                          variant="outlined"
                          fill={isDone || isCurrent}
                        />
                        {isCurrent ? (
                          <span className="mt-0.5 font-[family-name:var(--font-v2-arabic)] text-[9px] font-bold tracking-wider">
                            الحالي
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div
                      className={[
                        'max-w-[185px] rounded-xl border p-2.5 shadow-sm backdrop-blur-sm',
                        isCurrent
                          ? 'border-2 border-v2-primary/40 bg-v2-card p-3 shadow-md'
                          : isDone
                            ? 'border-v2-line/40 bg-v2-card/90'
                            : 'border-v2-line/30 bg-v2-action-tint/70',
                        onStart ? '' : 'text-left',
                      ].join(' ')}
                    >
                      {isDone ? (
                        <span className="font-[family-name:var(--font-v2-arabic)] text-[10px] font-bold text-v2-success">
                          مكتمل • Dia {row.day}
                        </span>
                      ) : isCurrent ? (
                        <span className="inline-flex items-center gap-1 font-[family-name:var(--font-v2-arabic)] text-[10px] font-bold text-v2-primary">
                          <span className="size-1.5 animate-ping rounded-full bg-v2-primary" />
                          محطتك الحالية • Dia {row.day}
                        </span>
                      ) : isBakra ? (
                        <span className="font-[family-name:var(--font-v2-arabic)] text-[10px] font-semibold text-v2-sand">
                          بكرة • Dia {row.day}
                        </span>
                      ) : (
                        <span className="font-[family-name:var(--font-v2-arabic)] text-[10px] font-semibold text-v2-sand">
                          مغلق • Dia {row.day}
                        </span>
                      )}
                      <p
                        className={[
                          'truncate font-[family-name:var(--font-v2-target)] text-xs font-bold text-v2-ink',
                          isLocked ? 'font-medium' : '',
                        ].join(' ')}
                        dir="ltr"
                      >
                        {row.situation_tl ?? row.title_tl}
                      </p>
                      <p
                        className={[
                          'font-[family-name:var(--font-v2-arabic)] text-[10px]',
                          isLocked ? 'text-v2-sand' : 'text-v2-ink-muted',
                        ].join(' ')}
                      >
                        {row.title_ar}
                      </p>
                      {showStepsFrac ? (
                        <p className="mt-0.5 font-[family-name:var(--font-v2-arabic)] text-[10px] font-semibold text-v2-primary">
                          {toEastern(row.steps_done!)}/{toEastern(row.steps_total!)}
                        </p>
                      ) : null}
                    </div>
                  </div>
                );

                const canOpen = Boolean(row.href);
                const rowClass = [
                  'flex items-center group',
                  onStart ? 'justify-start pe-10' : 'justify-end ps-10',
                  canOpen
                    ? 'cursor-pointer'
                    : 'cursor-not-allowed opacity-80',
                  isLocked && canOpen ? 'opacity-80' : '',
                ].join(' ');

                if (!canOpen) {
                  return (
                    <div key={row.day} ref={setFocusRef} className={rowClass}>
                      {tile}
                    </div>
                  );
                }

                return (
                  <Link
                    key={row.day}
                    href={row.href!}
                    ref={setFocusRef}
                    className={rowClass}
                  >
                    {tile}
                  </Link>
                );
              })}
            </div>
          </div>

          <div className="mt-3 flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={goNextWeek}
              disabled={!canGoNext}
              aria-label="الأسبوع الجاي — ٧ أيام كمان"
              className={[
                'flex size-11 items-center justify-center rounded-full border shadow-sm transition-colors',
                canGoNext
                  ? 'border-v2-line bg-v2-card text-v2-primary hover:bg-v2-primary-tint active:scale-95'
                  : 'cursor-not-allowed border-v2-line/40 bg-v2-paper-deep text-v2-sand',
              ].join(' ')}
            >
              <Icon name="keyboard_arrow_down" size={32} variant="outlined" />
            </button>
            {canGoNext ? (
              <p className="font-[family-name:var(--font-v2-arabic)] text-[11px] text-v2-ink-muted">
                الوحدة {toEastern(weekList[weekIndex + 1]!)} · ٧ أيام الجاي
              </p>
            ) : (
              <p className="font-[family-name:var(--font-v2-arabic)] text-[11px] text-v2-sand">
                آخر وحدة في المسار
              </p>
            )}
          </div>
        </section>
        ) : null}
      </div>
    </div>
  );
}

function serpentinePath(height: number): string {
  const midY = Math.max(540, height - 40);
  return `M 90 40
    C 220 70, 260 130, 245 160
    C 230 190, 80 230, 95 280
    C 110 330, 265 370, 245 420
    C 225 470, 100 500, 120 ${midY}`;
}
