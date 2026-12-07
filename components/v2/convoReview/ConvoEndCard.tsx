'use client';

import Link from 'next/link';
import { toArDigits } from '@/lib/v2/formatAr';

type Props = {
  peopleCount: number;
  firstTryCorrect: number;
  revisitLabels?: string[];
};

/** 21 §8 end card — counts only; Calm Kit chrome. */
export function ConvoEndCard({
  peopleCount,
  firstTryCorrect,
  revisitLabels = [],
}: Props) {
  return (
    <div className="w-full space-y-4 rounded-[20px] bg-[var(--ft-surface)] p-5 shadow-[var(--ft-shadow-soft)] ring-1 ring-[var(--ft-border)]">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-[var(--ft-mist)] text-2xl text-[var(--ft-sage)]">
          ✓
        </span>
        <h2 className="font-[family-name:var(--font-ft-ar)] text-lg font-bold text-[var(--ft-ink)]">
          خلصت المحادثة
        </h2>
      </div>
      <ul className="space-y-2 font-[family-name:var(--font-ft-ar)] text-sm text-[var(--ft-ink)]">
        <li>اتكلمت مع {toArDigits(peopleCount)} أشخاص</li>
        <li>{toArDigits(firstTryCorrect)} جملة صح من أول مرة</li>
      </ul>
      {revisitLabels.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {revisitLabels.slice(0, 6).map((label) => (
            <span
              key={label}
              className="rounded-full border border-[var(--ft-border)] bg-[var(--ft-mist)]/50 px-3 py-1 font-[family-name:var(--font-ft-pt)] text-xs text-[var(--ft-ink)]"
              dir="ltr"
            >
              {label}
            </span>
          ))}
        </div>
      ) : null}
      <Link
        href="/talk"
        className="flex min-h-12 w-full items-center justify-center rounded-[var(--ft-radius-control)] bg-[var(--ft-sage)] font-[family-name:var(--font-ft-ar)] text-sm font-bold text-[var(--ft-on-sage)]"
      >
        رجوع
      </Link>
    </div>
  );
}
