'use client';

import { useRef, useState } from 'react';
import { playSpeech } from '@/components/v2/player/speech';

export type SetCardValue = {
  tl: string;
  ar: string;
  tl_f?: string;
  n?: number;
  id?: string;
  image?: { url?: string; key?: string } | null;
};

type Props = {
  setType: 'number' | 'words';
  values: SetCardValue[];
  /** Egyptian teach lines (page mode shows above the grid). */
  teachEg?: string[];
  noteEg?: string;
  /** Hide teach lines when chat already showed them as Nour bubbles. */
  hideTeachEg?: boolean;
  /** Resolve image url for a value (e.g. from bank word card). */
  imageUrlFor?: (value: SetCardValue, index: number) => string | null | undefined;
  className?: string;
};

/** Related-words set grid — number (digit+word) or words (tl+ar+image). */
export function SetCard({
  setType,
  values,
  teachEg,
  noteEg,
  hideTeachEg = false,
  imageUrlFor,
  className,
}: Props) {
  const [playingAll, setPlayingAll] = useState(false);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  function valueKey(v: SetCardValue, i: number): string {
    if (typeof v.n === 'number') return `n:${v.n}`;
    if (v.id) return v.id;
    return `i:${i}:${v.tl}`;
  }

  function stop() {
    abortRef.current?.abort();
    abortRef.current = null;
    setPlayingAll(false);
    setActiveKey(null);
  }

  async function playOne(tl: string, key: string) {
    stop();
    const ac = new AbortController();
    abortRef.current = ac;
    setActiveKey(key);
    try {
      await playSpeech(tl, 'pt', ac.signal);
    } finally {
      if (abortRef.current === ac) {
        abortRef.current = null;
        setActiveKey(null);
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
      for (let i = 0; i < values.length; i++) {
        const v = values[i]!;
        if (ac.signal.aborted) break;
        setActiveKey(valueKey(v, i));
        await playSpeech(v.tl, 'pt', ac.signal);
        if (ac.signal.aborted) break;
        await new Promise((r) => setTimeout(r, 180));
      }
    } finally {
      if (abortRef.current === ac) {
        abortRef.current = null;
        setPlayingAll(false);
        setActiveKey(null);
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

      <div
        className={
          setType === 'number'
            ? 'grid grid-cols-4 gap-2 sm:grid-cols-5'
            : 'grid grid-cols-2 gap-2 sm:grid-cols-3'
        }
      >
        {values.map((v, i) => {
          const key = valueKey(v, i);
          const active = activeKey === key;
          const url = imageUrlFor?.(v, i) ?? v.image?.url ?? null;
          return (
            <button
              key={key}
              type="button"
              onClick={() => void playOne(v.tl, key)}
              className={`flex flex-col items-center justify-center rounded-v2-card border px-1.5 py-2.5 text-center transition-colors active:scale-[0.98] ${
                active
                  ? 'border-v2-primary bg-v2-primary-tint'
                  : 'border-v2-line bg-white hover:border-v2-primary/40'
              }`}
              aria-label={
                setType === 'number' && typeof v.n === 'number'
                  ? `${v.n} ${v.tl}`
                  : `${v.tl} ${v.ar}`
              }
            >
              {setType === 'number' && typeof v.n === 'number' ? (
                <>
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
                </>
              ) : (
                <>
                  {url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={url}
                      alt=""
                      className="mb-1 h-14 w-14 rounded-lg object-cover"
                    />
                  ) : (
                    <span
                      className="mb-1 flex h-14 w-14 items-center justify-center rounded-lg bg-v2-line/40 text-[10px] text-v2-ink-muted"
                      aria-hidden
                    >
                      —
                    </span>
                  )}
                  <span
                    dir="ltr"
                    className="font-[family-name:var(--font-v2-target)] text-sm font-semibold text-v2-ink"
                  >
                    {v.tl}
                  </span>
                  <span className="mt-0.5 font-[family-name:var(--font-v2-arabic)] text-[11px] text-v2-ink-muted">
                    {v.ar}
                  </span>
                </>
              )}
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

/** @deprecated */
export { SetCard as NumberSetCard };
