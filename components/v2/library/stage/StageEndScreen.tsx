'use client';

import type { LibraryEpisodeView } from '@/lib/v2/library/types';

type Props = {
  episode: LibraryEpisodeView;
  nextTitleAr?: string;
  onReplay: () => void;
  onNext?: () => void;
  onAddLine?: (lineIndex: number) => void;
  onPlayLine?: (lineIndex: number) => void;
};

export function StageEndScreen({
  episode,
  nextTitleAr,
  onReplay,
  onNext,
  onAddLine,
  onPlayLine,
}: Props) {
  const keep = episode.keep_line_indexes ?? [];
  const questions = episode.questions ?? [];
  const count = keep.length;

  return (
    <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-[390px] flex-col bg-[var(--color-v2-stage-paper)] px-5 py-8 text-[var(--color-v2-stage-ink)]">
      <p className="mb-1 text-center font-[family-name:var(--font-v2-arabic)] text-xs text-[var(--color-v2-cast-a)]">
        ملخص المكالمة
      </p>
      <h1 className="text-center font-[family-name:var(--font-v2-display-ar)] text-2xl font-bold">
        {count} جمل من المكالمة دي
      </h1>
      <p className="mt-2 text-center font-[family-name:var(--font-v2-arabic)] text-sm text-[var(--color-v2-stage-ink-muted)]">
        أهم العبارات اللي هتحتاجها
      </p>

      <ul className="mt-6 overflow-hidden rounded-2xl bg-white shadow-[var(--shadow-v2-soft)]">
        {keep.map((idx) => {
          const line = episode.lines[idx];
          if (!line) return null;
          return (
            <li
              key={idx}
              className="flex items-start gap-3 border-b border-v2-line px-4 py-3 last:border-b-0"
            >
              <div className="min-w-0 flex-1">
                <p
                  dir="ltr"
                  className="font-[family-name:var(--font-v2-target)] text-sm font-semibold"
                >
                  {line.tl}
                </p>
                <p className="mt-0.5 font-[family-name:var(--font-v2-arabic)] text-sm text-[var(--color-v2-cast-a)]">
                  {line.ar}
                </p>
                <button
                  type="button"
                  className="mt-1 font-[family-name:var(--font-v2-arabic)] text-xs text-[var(--color-v2-stage-ink-muted)]"
                  onClick={() => onAddLine?.(idx)}
                >
                  ضيفها
                </button>
              </div>
              <button
                type="button"
                aria-label="play line"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-v2-blob-inner-a)] text-[var(--color-v2-cast-a)]"
                onClick={() => onPlayLine?.(idx)}
              >
                ▶
              </button>
            </li>
          );
        })}
      </ul>

      {questions.length > 0 ? (
        <details className="mt-4 rounded-xl border border-v2-line bg-white px-4 py-3">
          <summary className="cursor-pointer font-[family-name:var(--font-v2-arabic)] text-sm">
            فهمت إيه؟ · {questions.length} أسئلة
          </summary>
          <ul className="mt-2 space-y-2">
            {questions.map((q, i) => (
              <li
                key={i}
                className="font-[family-name:var(--font-v2-arabic)] text-sm text-[var(--color-v2-stage-ink-muted)]"
              >
                {q.eg}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="mt-2 font-[family-name:var(--font-v2-arabic)] text-xs text-[var(--color-v2-stage-ink-muted)]"
          >
            تخطي
          </button>
        </details>
      ) : null}

      <div className="mt-auto flex flex-col gap-3 pt-8">
        <button
          type="button"
          className="rounded-v2-pill bg-[var(--color-v2-cast-a)] py-3 font-[family-name:var(--font-v2-arabic)] text-white"
          onClick={onReplay}
        >
          اسمعها تاني
        </button>
        <button
          type="button"
          className="rounded-v2-pill border border-[var(--color-v2-cast-a)] py-3 font-[family-name:var(--font-v2-arabic)] text-[var(--color-v2-cast-a)]"
          onClick={onNext}
        >
          الحلقة الجاية
        </button>
        {nextTitleAr ? (
          <p className="text-center font-[family-name:var(--font-v2-arabic)] text-xs text-[var(--color-v2-stage-ink-muted)]">
            الحلقة الجاية: {nextTitleAr}
          </p>
        ) : null}
      </div>
    </div>
  );
}
