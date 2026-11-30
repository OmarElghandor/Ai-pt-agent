'use client';

import { useEffect, useRef, useState } from 'react';
import type { LibraryCastMember, LibraryLine } from '@/lib/v2/library/types';

type Props = {
  open: boolean;
  onClose: () => void;
  lines: LibraryLine[];
  cast: LibraryCastMember[];
  currentLineIndex: number | null;
  onSeekLine: (lineIndex: number) => void;
  showAllMeanings: boolean;
};

export function TranscriptSheet({
  open,
  onClose,
  lines,
  cast,
  currentLineIndex,
  onSeekLine,
  showAllMeanings,
}: Props) {
  const currentRef = useRef<HTMLButtonElement | null>(null);
  const [openMeanings, setOpenMeanings] = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (!open) return;
    currentRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [open, currentLineIndex]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30">
      <div
        role="dialog"
        aria-label="النص كله"
        className="flex max-h-[70vh] w-full max-w-[390px] flex-col rounded-t-3xl bg-white shadow-[var(--shadow-v2-soft)]"
      >
        <div className="flex items-center justify-between border-b border-v2-line px-4 py-3">
          <button
            type="button"
            className="font-[family-name:var(--font-v2-arabic)] text-sm text-[var(--color-v2-stage-ink-muted)]"
            onClick={onClose}
          >
            إغلاق
          </button>
          <h2 className="font-[family-name:var(--font-v2-arabic)] text-base font-semibold">
            النص كله
          </h2>
          <span className="w-10" />
        </div>
        <ul className="flex-1 overflow-y-auto px-3 py-2">
          {lines.map((line, i) => {
            const member = cast.find((c) => c.key === line.speaker);
            const current = i === currentLineIndex;
            const showAr = showAllMeanings || openMeanings[i];
            return (
              <li key={i}>
                <button
                  type="button"
                  ref={current ? currentRef : undefined}
                  data-testid={current ? 'transcript-current' : `transcript-line-${i}`}
                  className={`mb-1 flex w-full flex-col gap-1 rounded-xl px-3 py-2 text-start ${
                    current ? 'bg-[var(--color-v2-blob-inner-b)]' : ''
                  }`}
                  onClick={() => onSeekLine(i)}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="flex h-7 w-7 items-center justify-center rounded-full text-xs text-white"
                      style={{
                        backgroundColor:
                          member?.accent ?? 'var(--color-v2-cast-a)',
                      }}
                    >
                      {(member?.name_tl ?? line.speaker).slice(0, 1)}
                    </span>
                    <span className="text-xs text-[var(--color-v2-stage-ink-muted)]">
                      {member?.name_tl ?? line.speaker}
                    </span>
                    <span className="ms-auto text-xs text-[var(--color-v2-cast-a)]">
                      ▶
                    </span>
                  </div>
                  <span
                    dir="ltr"
                    className="font-[family-name:var(--font-v2-target)] text-sm font-semibold"
                  >
                    {line.tl}
                  </span>
                  {showAr ? (
                    <span className="font-[family-name:var(--font-v2-arabic)] text-xs text-[var(--color-v2-stage-ink-muted)]">
                      {line.ar}
                    </span>
                  ) : (
                    <span
                      role="button"
                      tabIndex={0}
                      className="font-[family-name:var(--font-v2-arabic)] text-xs text-[var(--color-v2-cast-a)]"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenMeanings((m) => ({ ...m, [i]: true }));
                      }}
                    >
                      المعنى
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
