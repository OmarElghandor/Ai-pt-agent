'use client';

import Link from 'next/link';
import { Icon } from '@/components/v2/Icon';

const EASTERN = '٠١٢٣٤٥٦٧٨٩';

function eastern(n: number): string {
  return String(n).replace(/\d/g, (d) => EASTERN[Number(d)]!);
}

export function LessonChatHeader({
  day,
  titleEg,
  stepTitle,
  stepIndex,
  stepCount,
  mode,
  muted,
  onToggleMode,
  onToggleMute,
}: {
  day: number;
  titleEg?: string;
  stepTitle: string;
  stepIndex: number;
  stepCount: number;
  mode: 'chat' | 'pages';
  muted: boolean;
  onToggleMode: (mode: 'chat' | 'pages') => void;
  onToggleMute: () => void;
}) {
  const current = Math.min(stepIndex + 1, Math.max(stepCount, 1));
  const total = Math.max(stepCount, 1);

  return (
    <header className="sticky top-0 z-20 border-b border-v2-rule bg-v2-paper/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-lg items-center gap-2 px-3 py-2">
        <Link
          href={`/day/${day}`}
          aria-label="رجوع"
          className="flex h-10 w-10 items-center justify-center rounded-full text-v2-ink"
        >
          <Icon name="arrow_forward" className="text-xl" />
        </Link>
        <div className="min-w-0 flex-1 text-center font-[family-name:var(--font-v2-arabic)]">
          <p className="truncate text-sm font-semibold text-v2-ink">
            {titleEg ?? `يوم ${eastern(day)}`}
            <span className="mx-1 text-v2-ink-muted">·</span>
            <span className="font-[family-name:var(--font-v2-ui)] text-v2-ink-muted">
              Dia {day}
            </span>
          </p>
        </div>
        <button
          type="button"
          aria-label={muted ? 'صوت نور مقفول' : 'صوت نور'}
          onClick={onToggleMute}
          className="flex h-10 w-10 items-center justify-center rounded-full text-v2-ink"
        >
          <Icon name={muted ? 'volume_off' : 'volume_up'} className="text-xl" />
        </button>
      </div>

      <div className="mx-auto flex max-w-lg flex-col gap-2 px-4 pb-3">
        <div className="flex items-center justify-center gap-1 rounded-full border border-v2-rule bg-v2-card p-0.5 text-xs font-[family-name:var(--font-v2-arabic)]">
          <button
            type="button"
            onClick={() => onToggleMode('chat')}
            className={
              mode === 'chat'
                ? 'rounded-full bg-v2-primary px-3 py-1.5 font-semibold text-white'
                : 'rounded-full px-3 py-1.5 text-v2-ink-muted'
            }
          >
            شات
          </button>
          <button
            type="button"
            onClick={() => onToggleMode('pages')}
            className={
              mode === 'pages'
                ? 'rounded-full bg-v2-primary px-3 py-1.5 font-semibold text-white'
                : 'rounded-full px-3 py-1.5 text-v2-ink-muted'
            }
          >
            صفحات
          </button>
        </div>

        <div className="flex items-baseline justify-between gap-2 font-[family-name:var(--font-v2-arabic)]">
          <span className="text-sm font-medium text-v2-ink">{stepTitle}</span>
          <span className="text-xs text-v2-ink-muted" dir="rtl">
            {eastern(current)} / {eastern(total)}
          </span>
        </div>

        <div className="flex h-1.5 flex-row-reverse gap-1" dir="rtl">
          {Array.from({ length: total }, (_, i) => {
            const filled = i < current;
            return (
              <div
                key={i}
                className={
                  filled
                    ? 'h-full flex-1 rounded-full bg-v2-primary'
                    : 'h-full flex-1 rounded-full bg-v2-rule'
                }
              />
            );
          })}
        </div>
      </div>
    </header>
  );
}
