'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/v2/Icon';
import { WeekProgressBar } from '@/components/v2/home/WeekProgressBar';
import { toArDigits } from '@/lib/v2/formatAr';
import type { WeeksSummaryBlock } from '@/lib/v2/progress/weekCounts';
import { dayMapHref } from '@/lib/v2/progress/weekHomeUi';

type CurrentDaySteps = {
  completed: boolean;
  day_map_href: string;
  first_step_href: string | null;
  next_step: { title: string; href: string | null } | null;
} | null;

export function WeekMissions({
  weeks,
  currentDay,
  currentDaySteps,
  currentDaySeq = null,
}: {
  weeks: WeeksSummaryBlock;
  currentDay: number | null;
  currentDaySteps: CurrentDaySteps;
  /** Study-order Dia number; falls back to day id. */
  currentDaySeq?: number | null;
}) {
  const current = weeks.current_week;
  const weekProgress =
    current != null
      ? weeks.weeks.find((w) => w.number === current.number)
      : null;
  const [open, setOpen] = useState(false);

  if (!current || !weekProgress) return null;

  const review = weeks.week_review;
  const reviewLocked = !review || review.status === 'locked';
  const lessonHref =
    currentDaySteps?.next_step?.href ??
    currentDaySteps?.first_step_href ??
    (currentDay != null ? dayMapHref(currentDay) : null);
  const diaNum = currentDaySeq ?? currentDay;
  const opensAfterSeq =
    review?.opens_after_seq ?? review?.opens_after_day ?? null;

  return (
    <section
      className="rounded-2xl border border-v2-line bg-v2-card shadow-[0_1px_3px_rgba(0,0,0,0.03)]"
      data-week-missions="1"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3.5 py-3 text-start"
        aria-expanded={open}
      >
        <div className="min-w-0 space-y-1">
          <p className="font-[family-name:var(--font-v2-arabic)] text-sm font-bold text-v2-ink">
            مهام الأسبوع {toArDigits(current.number)}
          </p>
          <p className="font-[family-name:var(--font-v2-arabic)] text-[11px] text-v2-ink-muted">
            درستها {toArDigits(weekProgress.studied)} · اتحفظت{' '}
            {toArDigits(weekProgress.mastered)}
          </p>
        </div>
        <Icon
          name={open ? 'expand_less' : 'expand_more'}
          size={24}
          variant="outlined"
          className="shrink-0 text-v2-ink-muted"
        />
      </button>

      {open ? (
        <div className="space-y-2.5 border-t border-v2-line px-3.5 py-3">
          <WeekProgressBar
            total={weekProgress.total}
            studied={weekProgress.studied}
            mastered={weekProgress.mastered}
          />

          {currentDay != null && !currentDaySteps?.completed ? (
            <Link
              href={lessonHref ?? dayMapHref(currentDay)}
              className="flex items-center justify-between gap-2 rounded-xl bg-v2-primary-tint px-3 py-2.5"
            >
              <span className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-ink">
                درس النهارده · Dia{' '}
                {toArDigits(diaNum ?? currentDay)}
              </span>
              <span className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-primary">
                {currentDaySteps?.next_step ? 'كمّل' : 'ابدأ'}
              </span>
            </Link>
          ) : currentDay != null ? (
            <p className="rounded-xl bg-v2-paper-deep px-3 py-2.5 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-success">
              درس النهارده خلص ✓
            </p>
          ) : null}

          {reviewLocked ? (
            <p
              className="rounded-xl border border-v2-line/60 bg-v2-paper-deep px-3 py-2.5 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted"
              aria-disabled="true"
            >
              مراجعة الأسبوع
              {opensAfterSeq != null
                ? ` · بتفتح بعد Dia ${toArDigits(opensAfterSeq)}`
                : ' · لسه'}
            </p>
          ) : (
            <Link
              href={
                review?.status === 'done'
                  ? `/review?week=${current.number}&repeat=1`
                  : `/review?week=${current.number}`
              }
              className="flex items-center justify-between gap-2 rounded-xl bg-v2-primary-tint px-3 py-2.5"
            >
              <span className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-ink">
                مراجعة الأسبوع {toArDigits(current.number)}
              </span>
              <span className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-primary">
                {review?.status === 'done'
                  ? 'تاني'
                  : review?.status === 'in_progress'
                    ? `جولة ${toArDigits(review.rounds_done)}`
                    : 'ابدأ'}
              </span>
            </Link>
          )}

          <Link
            href="/cards?tab=levels"
            className="block text-center font-[family-name:var(--font-v2-arabic)] text-xs font-semibold text-v2-primary"
          >
            كروت الأسبوع في المستويات
          </Link>
        </div>
      ) : null}
    </section>
  );
}
