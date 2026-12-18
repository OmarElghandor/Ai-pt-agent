'use client';

import Link from 'next/link';
import { Icon } from '@/components/v2/Icon';

const EASTERN = '٠١٢٣٤٥٦٧٨٩';

function eastern(n: number): string {
  return String(n).replace(/\d/g, (d) => EASTERN[Number(d)]!);
}

export function LessonChatHeader({
  day,
  stepIndex,
  stepCount,
  muted,
  onToggleMode,
  onToggleMute,
}: {
  day: number;
  /** Kept for call-site compatibility; slim header no longer shows situation title. */
  titleEg?: string;
  /** Kept for call-site compatibility; slim header uses the continuous line only. */
  stepTitle?: string;
  stepIndex: number;
  stepCount: number;
  mode?: 'chat' | 'pages';
  muted: boolean;
  onToggleMode: (mode: 'chat' | 'pages') => void;
  onToggleMute: () => void;
}) {
  const current = Math.min(stepIndex + 1, Math.max(stepCount, 1));
  const total = Math.max(stepCount, 1);
  const progressPct = Math.round((current / total) * 100);

  return (
    <header className="sticky top-0 z-30 w-full shrink-0 bg-v2-paper/95 backdrop-blur-sm">
      <div className="flex h-[52px] w-full items-center justify-between px-4">
        <Link
          href={`/day/${day}`}
          aria-label="رجوع"
          className="flex h-9 w-9 items-center justify-center rounded-full text-v2-ink-muted hover:bg-v2-panel hover:text-v2-ink"
        >
          <Icon name="arrow_forward" size={20} />
        </Link>

        <h1 className="font-[family-name:var(--font-v2-arabic)] text-base font-bold tracking-tight text-v2-ink">
          يوم {eastern(day)}
          <span className="mx-1 text-v2-ink-muted">·</span>
          <span
            dir="ltr"
            className="inline-block font-[family-name:var(--font-v2-ui)] font-normal text-v2-ink-muted"
          >
            Dia {day}
          </span>
        </h1>

        <div className="flex items-center gap-0.5">
          <Link
            href={`/day/${day}`}
            aria-label="تفاصيل اليوم"
            className="flex h-9 w-9 items-center justify-center rounded-full text-v2-ink-muted hover:bg-v2-panel hover:text-v2-ink"
          >
            <Icon name="map" size={20} />
          </Link>
          <button
            type="button"
            aria-label="عرض الشرائح"
            onClick={() => onToggleMode('pages')}
            className="flex h-9 w-9 items-center justify-center rounded-full text-v2-ink-muted hover:bg-v2-panel hover:text-v2-ink"
          >
            <Icon name="view_carousel" size={20} />
          </button>
          <button
            type="button"
            aria-label={muted ? 'صوت نور مقفول' : 'صوت نور'}
            onClick={onToggleMute}
            className="flex h-9 w-9 items-center justify-center rounded-full text-v2-primary hover:bg-v2-panel hover:text-v2-ink"
          >
            <Icon name={muted ? 'volume_off' : 'volume_up'} size={20} />
          </button>
        </div>
      </div>

      {/* 2px progress — fills from the right in RTL */}
      <div
        className="h-[2px] w-full overflow-hidden bg-v2-panel"
        role="progressbar"
        aria-valuenow={current}
        aria-valuemin={1}
        aria-valuemax={total}
        aria-label={`التقدم ${eastern(current)} من ${eastern(total)}`}
      >
        <div
          className="ml-auto h-full bg-v2-primary transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </header>
  );
}
