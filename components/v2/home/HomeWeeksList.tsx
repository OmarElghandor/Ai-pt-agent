'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/v2/Icon';
import { WeekProgressBar } from '@/components/v2/home/WeekProgressBar';
import { toArDigits } from '@/lib/v2/formatAr';
import type {
  WeekDayDeckSummary,
  WeekProgressSummary,
  WeeksSummaryBlock,
} from '@/lib/v2/progress/weekCounts';
import {
  dayChatHref,
  deckTileHref,
  isDeckTileTappable,
  lockedDeckLabel,
  nextWeekLockedLabel,
  verbsTabHref,
  weekHeaderChip,
} from '@/lib/v2/progress/weekHomeUi';

function TilePicture({ imageKey }: { imageKey: string }) {
  if (!imageKey) {
    return <div className="h-20 w-full rounded-xl bg-v2-primary-tint" />;
  }
  return (
    <div className="relative h-20 w-full overflow-hidden rounded-xl bg-[#E8EEEC]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/v2/images/${encodeURIComponent(imageKey)}`}
        alt=""
        className="absolute inset-0 h-full w-full object-cover"
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).style.display = 'none';
        }}
      />
    </div>
  );
}

function LessonDeckTile({ day }: { day: WeekDayDeckSummary }) {
  if (day.is_story || day.is_light) return null;

  const locked = !isDeckTileTappable(day.status);

  if (locked) {
    return (
      <div
        className="flex min-h-[7.5rem] flex-col items-center justify-center gap-1 rounded-2xl bg-v2-primary p-3 text-center shadow-[0_8px_24px_-4px_rgba(23,31,29,0.04)]"
        aria-disabled="true"
        data-locked="1"
      >
        <p
          dir="ltr"
          className="line-clamp-3 font-[family-name:var(--font-v2-target)] text-sm font-semibold text-white"
        >
          {day.title_tl}
        </p>
        <p className="font-[family-name:var(--font-v2-arabic)] text-[11px] text-white/80">
          {lockedDeckLabel(day.seq)}
        </p>
      </div>
    );
  }

  return (
    <Link
      href={deckTileHref(day.deck_id)}
      className="relative flex flex-col gap-2 rounded-2xl border border-[#D5DEDA] bg-white p-3 shadow-[0_8px_24px_-4px_rgba(23,31,29,0.04)] transition hover:border-v2-primary active:scale-[0.98]"
    >
      <span className="absolute start-2 top-2 z-10 flex size-6 items-center justify-center rounded-full bg-v2-primary text-xs font-bold text-white shadow-sm">
        {toArDigits(day.seq)}
      </span>
      <TilePicture imageKey={day.image_key} />
      <div className="space-y-0.5 text-center">
        <h3
          dir="ltr"
          className="line-clamp-2 font-[family-name:var(--font-v2-target)] text-[14px] font-semibold leading-5 text-v2-ink"
        >
          {day.title_tl}
        </h3>
        <p className="line-clamp-1 font-[family-name:var(--font-v2-arabic)] text-[13px] text-[#5F6B67]">
          {day.title_ar}
        </p>
        <p className="font-[family-name:var(--font-v2-arabic)] text-[11px] font-semibold text-v2-primary">
          {toArDigits(day.deck_total)} كارت
        </p>
        {day.status === 'open' || day.status === 'in_progress' ? (
          <p className="font-[family-name:var(--font-v2-arabic)] text-[10px] text-v2-ink-muted">
            ابدأ الدرس الأول
          </p>
        ) : null}
        <WeekProgressBar
          total={day.deck_total}
          studied={day.deck_studied}
          mastered={day.deck_mastered}
          className="mt-1"
        />
      </div>
    </Link>
  );
}

function DaysRow({
  week,
  currentDay,
}: {
  week: WeekProgressSummary;
  currentDay: number | null;
}) {
  return (
    <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {week.days.map((d) => {
        const isToday = currentDay === d.day;
        const done = d.status === 'completed';
        const locked = d.status === 'locked';
        const light = d.is_light || d.is_story;
        const chip = (
          <span
            className={[
              'flex shrink-0 flex-col items-center justify-center rounded-xl px-2.5 py-1.5 text-center',
              isToday
                ? 'bg-v2-primary text-white'
                : done
                  ? 'bg-v2-primary-tint text-v2-primary'
                  : locked
                    ? 'bg-v2-paper-deep text-v2-ink-muted'
                    : 'bg-v2-card text-v2-ink border border-v2-line',
            ].join(' ')}
          >
            <span className="font-[family-name:var(--font-v2-target)] text-[11px] font-bold">
              {light ? '🌿' : `Dia ${d.seq}`}
            </span>
            <span className="font-[family-name:var(--font-v2-arabic)] text-[10px]">
              {done ? '✓' : locked ? 'بكرة' : light ? 'يوم راحة' : isToday ? 'النهارده' : ''}
            </span>
          </span>
        );
        if (locked || light) {
          return (
            <span key={d.day} aria-disabled={locked || undefined}>
              {chip}
            </span>
          );
        }
        return (
          <Link key={d.day} href={dayChatHref(d.day)}>
            {chip}
          </Link>
        );
      })}
    </div>
  );
}

function WeekReviewTile({
  weeks,
  weekNumber,
  folded,
}: {
  weeks: WeeksSummaryBlock;
  weekNumber: number;
  folded?: boolean;
}) {
  const review = weeks.week_review;
  const isCurrent = weeks.current_week?.number === weekNumber;
  if (!isCurrent && !folded) return null;

  if (!isCurrent) {
    return (
      <Link
        href={`/review?week=${weekNumber}&repeat=1`}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-v2-line bg-v2-card px-3 py-2.5"
      >
        <span className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-ink">
          راجع الأسبوع ده تاني
        </span>
        <span className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-primary">
          مراجعة
        </span>
      </Link>
    );
  }

  if (!review || review.status === 'locked') {
    return (
      <p
        className="rounded-xl border border-v2-line/60 bg-v2-paper-deep px-3 py-2.5 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted"
        aria-disabled="true"
      >
        مراجعة الأسبوع
        {review?.opens_after_seq != null
          ? ` · بتفتح يوم الراحة · بعد Dia ${toArDigits(review.opens_after_seq)}`
          : ' · بتفتح يوم الراحة'}
      </p>
    );
  }

  const label =
    review.status === 'done'
      ? `خلصت ✓${review.done_at ? ` · ${review.done_at}` : ''}`
      : review.status === 'in_progress'
        ? `جولة ${toArDigits(review.rounds_done + 1)} من ${toArDigits(review.rounds_total)}`
        : 'لسه';

  return (
    <Link
      href={
        review.status === 'done'
          ? `/review?week=${weekNumber}&repeat=1`
          : `/review?week=${weekNumber}`
      }
      className="flex w-full items-center justify-between gap-2 rounded-xl bg-v2-primary-tint px-3 py-2.5"
    >
      <span className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-ink">
        مراجعة الأسبوع {toArDigits(weekNumber)}
      </span>
      <span className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-primary">
        {label}
      </span>
    </Link>
  );
}

function WeekSection({
  week,
  open,
  onToggle,
  currentDay,
  weeks,
  lockedPreview = false,
}: {
  week: WeekProgressSummary;
  open: boolean;
  onToggle: () => void;
  currentDay: number | null;
  weeks: WeeksSummaryBlock;
  lockedPreview?: boolean;
}) {
  const lessonDays = week.days.filter((d) => !d.is_story && !d.is_light);

  return (
    <section
      className="overflow-hidden rounded-2xl border border-v2-line bg-v2-card shadow-[0_1px_3px_rgba(0,0,0,0.03)]"
      data-home-week={week.number}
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
              الأسبوع {toArDigits(week.number)}
            </h3>
            <span className="rounded-md bg-v2-paper-deep px-2 py-0.5 font-[family-name:var(--font-v2-arabic)] text-[11px] font-semibold text-v2-ink-muted">
              {lockedPreview && weeks.next_week
                ? nextWeekLockedLabel({
                    number: weeks.next_week.number,
                    opens_after_seq: weeks.next_week.opens_after_seq,
                  })
                : weekHeaderChip({
                    length: week.length,
                    firstSeq: week.first_seq,
                    lastSeq: week.last_seq,
                  })}
            </span>
          </div>
          {!lockedPreview ? (
            <>
              <p className="font-[family-name:var(--font-v2-arabic)] text-[11px] text-v2-ink-muted">
                {toArDigits(week.total)} كلمة · درستها {toArDigits(week.studied)} · اتحفظت{' '}
                {toArDigits(week.mastered)}
              </p>
              <WeekProgressBar
                total={week.total}
                studied={week.studied}
                mastered={week.mastered}
              />
            </>
          ) : null}
        </div>
        <Icon
          name={open ? 'expand_less' : 'expand_more'}
          size={24}
          variant="outlined"
          className="shrink-0 text-v2-ink-muted"
        />
      </button>

      {open ? (
        <div className="space-y-3 border-t border-v2-line px-3.5 py-3">
          {!lockedPreview ? (
            <DaysRow week={week} currentDay={currentDay} />
          ) : null}
          <div className="grid grid-cols-2 gap-2.5">
            {lessonDays.map((d) =>
              lockedPreview ? (
                <div
                  key={d.day}
                  className="flex min-h-[7.5rem] flex-col items-center justify-center rounded-2xl bg-v2-primary p-3 text-center"
                  aria-disabled="true"
                  data-locked="1"
                >
                  <p
                    dir="ltr"
                    className="line-clamp-3 font-[family-name:var(--font-v2-target)] text-sm font-semibold text-white"
                  >
                    {d.title_tl}
                  </p>
                </div>
              ) : (
                <LessonDeckTile key={d.day} day={d} />
              ),
            )}
            {!lockedPreview && week.has_verbs ? (
              <Link
                href={verbsTabHref()}
                className="relative flex min-h-[7.5rem] flex-col items-center justify-center gap-1 rounded-2xl border border-[#D5DEDA] bg-white p-3 text-center"
              >
                <span className="rounded-full bg-v2-primary-tint px-2 py-0.5 font-[family-name:var(--font-v2-arabic)] text-[10px] font-bold text-v2-primary">
                  أفعال
                </span>
                <p className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-ink">
                  الأفعال · الأسبوع {toArDigits(week.number)}
                </p>
              </Link>
            ) : null}
          </div>
          {!lockedPreview ? (
            <WeekReviewTile
              weeks={weeks}
              weekNumber={week.number}
              folded={weeks.current_week?.number !== week.number}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export function HomeWeeksList({
  weeks,
  currentDay,
}: {
  weeks: WeeksSummaryBlock;
  currentDay: number | null;
}) {
  const currentNum = weeks.current_week?.number ?? null;
  const [openWeek, setOpenWeek] = useState<number | null>(currentNum);

  const pastAndCurrent = weeks.weeks
    .slice()
    .sort((a, b) => b.number - a.number);

  return (
    <div className="flex flex-col gap-3" data-home-weeks="1">
      {pastAndCurrent.map((w) => (
        <WeekSection
          key={w.number}
          week={w}
          open={openWeek === w.number}
          onToggle={() =>
            setOpenWeek((n) => (n === w.number ? null : w.number))
          }
          currentDay={currentDay}
          weeks={weeks}
        />
      ))}
      {weeks.next_week ? (
        <WeekSection
          week={{
            number: weeks.next_week.number,
            first: weeks.next_week.first,
            last: weeks.next_week.first,
            first_seq: weeks.next_week.first_seq,
            last_seq: weeks.next_week.first_seq,
            length: weeks.next_week.days.length,
            lesson_count: weeks.next_week.days.filter(
              (d) => !d.is_story && !d.is_light,
            ).length,
            lesson_days: weeks.next_week.days
              .filter((d) => !d.is_story && !d.is_light)
              .map((d) => d.day),
            story_day:
              weeks.next_week.days.find((d) => d.is_story)?.day ?? null,
            light_day:
              weeks.next_week.days.find((d) => d.is_light)?.day ?? null,
            total: 0,
            studied: 0,
            mastered: 0,
            has_verbs: false,
            days: weeks.next_week.days.map((d) => ({
              day: d.day,
              seq: d.seq,
              status: 'locked' as const,
              deck_id: `day:${d.day}`,
              deck_total: 0,
              deck_studied: 0,
              deck_mastered: 0,
              title_tl: d.title_tl,
              title_ar: d.title_ar,
              image_key: '',
              is_story: d.is_story,
              is_light: d.is_light,
            })),
          }}
          open={openWeek === weeks.next_week.number}
          onToggle={() =>
            setOpenWeek((n) =>
              n === weeks.next_week!.number ? null : weeks.next_week!.number,
            )
          }
          currentDay={currentDay}
          weeks={weeks}
          lockedPreview
        />
      ) : null}
    </div>
  );
}
