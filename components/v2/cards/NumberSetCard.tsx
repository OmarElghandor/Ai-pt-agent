'use client';

import { useRef, useState } from 'react';
import { playSpeech } from '@/components/v2/player/speech';

export type NumberSetValue = {
  n: number;
  tl: string;
  tl_f?: string;
};

type Props = {
  values: NumberSetValue[];
  /** Egyptian teach lines (page mode shows above the grid). */
  teachEg?: string[];
  noteEg?: string;
  /** Hide teach lines when chat already showed them as Nour bubbles. */
  hideTeachEg?: boolean;
  className?: string;
};

/** Digit↔word grid for a code-owned number_set — tap tile or play all. */
export function NumberSetCard({
  values,
  teachEg,
  noteEg,
  hideTeachEg = false,
  className,
}: Props) {
  const [playingAll, setPlayingAll] = useState(false);
  const [activeN, setActiveN] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  function stop() {
    abortRef.current?.abort();
    abortRef.current = null;
    setPlayingAll(false);
    setActiveN(null);
  }

  async function playOne(tl: string, n: number) {
    stop();
    const ac = new AbortController();
    abortRef.current = ac;
    setActiveN(n);
    try {
      await playSpeech(tl, 'pt', ac.signal);
    } finally {
      if (abortRef.current === ac) {
        abortRef.current = null;
        setActiveN(null);
      }
    }
  }

  async function playAll() {
    if (playingAll) {
      stop();
      return;
    }
    const ac = new AbortController();
    abortRef.current = ac;
    setPlayingAll(true);
    try {
      for (const v of values) {
        if (ac.signal.aborted) break;
        setActiveN(v.n);
        await playSpeech(v.tl, 'pt', ac.signal);
        if (ac.signal.aborted) break;
        await new Promise((r) => setTimeout(r, 180));
      }
    } finally {
      if (abortRef.current === ac) {
        abortRef.current = null;
        setPlayingAll(false);
        setActiveN(null);
      }
    }
  }

  const showTeach = !hideTeachEg && (teachEg?.length ?? 0) > 0;

  return (
    <div className={className ?? 'space-y-3'}>
      {showTeach
        ? teachEg!.map((line) => (
            <p
              key={line}
              className="font-[family-name:var(--font-v2-arabic)] text-sm leading-relaxed text-v2-ink"
            >
              {line}
            </p>
          ))
        : null}

      <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
        {values.map((v) => {
          const active = activeN === v.n;
          return (
            <button
              key={v.n}
              type="button"
              onClick={() => void playOne(v.tl, v.n)}
              className={`flex flex-col items-center justify-center rounded-v2-card border px-1.5 py-2.5 text-center transition-colors active:scale-[0.98] ${
                active
                  ? 'border-v2-primary bg-v2-primary-tint'
                  : 'border-v2-line bg-white hover:border-v2-primary/40'
              }`}
              aria-label={`${v.n} ${v.tl}`}
            >
              <span
                dir="ltr"
                className="font-[family-name:var(--font-v2-target)] text-2xl font-bold tabular-nums text-v2-primary"
              >
                {v.n}
              </span>
              <span
                dir="ltr"
                className="mt-0.5 font-[family-name:var(--font-v2-target)] text-xs font-semibold text-v2-ink"
              >
                {v.tl}
              </span>
              {v.tl_f ? (
                <span
                  dir="ltr"
                  className="font-[family-name:var(--font-v2-target)] text-[10px] text-v2-ink-muted"
                >
                  {v.tl_f}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => void playAll()}
        className="flex w-full items-center justify-center gap-2 rounded-full border border-v2-primary bg-v2-primary-tint/50 py-2.5 font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-primary transition-colors hover:bg-v2-primary-tint"
      >
        {playingAll ? 'وقّف' : 'اسمعهم كلهم'}
      </button>

      {noteEg ? (
        <p className="font-[family-name:var(--font-v2-arabic)] text-xs leading-relaxed text-v2-ink-muted">
          {noteEg}
        </p>
      ) : null}
    </div>
  );
}
