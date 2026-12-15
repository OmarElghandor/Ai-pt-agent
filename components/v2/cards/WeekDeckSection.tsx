'use client';

import Link from 'next/link';
import { Icon } from '@/components/v2/Icon';
import { WeekProgressBar } from '@/components/v2/home/WeekProgressBar';
import { toArDigits } from '@/lib/v2/formatAr';
import type {
  WeekDayDeckSummary,
  WeekProgressSummary,
} from '@/lib/v2/progress/weekCounts';
import {
  deckTileHref,
  isDeckTileTappable,
  weekLessonDaysChip,
} from '@/lib/v2/progress/weekHomeUi';

function TilePicture({ imageKey }: { imageKey: string }) {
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
        className="flex min-h-[7.5rem] flex-col items-center justify-center rounded-2xl bg-v2-primary p-3 text-center shadow-[0_8px_24px_-4px_rgba(23,31,29,0.04)]"
        aria-disabled="true"
        data-locked="1"
      >
        <p
          dir="ltr"
          className="line-clamp-3 font-[family-name:var(--font-v2-target)] text-sm font-semibold text-white"
        >
          {day.title_tl}
        </p>
        <p className="mt-1 font-[family-name:var(--font-v2-arabic)] text-[11px] text-white/80">
          يفتح Dia {toArDigits(day.seq)}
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

export function WeekDeckSection({
  week,
  open,
  onToggle,
  lockedPreview = false,
}: {
  week: WeekProgressSummary;
  open: boolean;
  onToggle: () => void;
  /** Future week: all teal locked tiles. */
  lockedPreview?: boolean;
}) {
  const lessonDaySet =
    week.lesson_days.length > 0
      ? new Set(week.lesson_days)
      : null;
  const lessonDays = week.days
    .filter((d) =>
      lessonDaySet
        ? lessonDaySet.has(d.day)
        : !d.is_story && !d.is_light,
    )
    .slice(0, 6);

  return (
    <section
      className="overflow-hidden rounded-2xl border border-v2-line/60 bg-v2-paper-deep/40"
      data-week-deck-section={week.number}
    >
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-2 px-3 py-2.5 text-start"
        aria-expanded={open}
      >
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-[family-name:var(--font-v2-arabic)] text-sm font-bold text-v2-ink">
              الأسبوع {toArDigits(week.number)}
            </h3>
            <span className="rounded-md bg-white/80 px-2 py-0.5 font-[family-name:var(--font-v2-arabic)] text-[11px] font-semibold text-v2-ink-muted">
              {weekLessonDaysChip(week.lesson_count)}
            </span>
          </div>
          {!lockedPreview ? (
            <WeekProgressBar
              total={week.total}
              studied={week.studied}
              mastered={week.mastered}
            />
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
        <div className="grid grid-cols-2 gap-2.5 px-3 pb-3">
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
        </div>
      ) : null}
    </section>
  );
}
