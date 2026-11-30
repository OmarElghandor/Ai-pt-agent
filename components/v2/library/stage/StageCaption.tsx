'use client';

import type { LibraryCastMember, LibraryLine } from '@/lib/v2/library/types';
import {
  currentTokenIndexAt,
  starredTokenOnLine,
} from '@/lib/v2/library/player/captionTokens';

type Props = {
  lines: LibraryLine[];
  cast: LibraryCastMember[];
  lineIndex: number | null;
  currentTime: number;
  showAllMeanings: boolean;
  meaningOpen: boolean;
  onToggleMeaning: () => void;
  onWordTap: (word: string, line: LibraryLine) => void;
  onAddStarred?: (token: {
    text: string;
    say?: string;
    meaning_ar?: string;
  }) => void;
};

export function StageCaption({
  lines,
  cast,
  lineIndex,
  currentTime,
  showAllMeanings,
  meaningOpen,
  onToggleMeaning,
  onWordTap,
  onAddStarred,
}: Props) {
  const current = lineIndex != null ? lines[lineIndex] : null;
  const prev =
    lineIndex != null && lineIndex > 0 ? lines[lineIndex - 1] : null;
  const accent =
    cast.find((c) => c.key === current?.speaker)?.accent ??
    'var(--color-v2-cast-a)';
  const prevName =
    cast.find((c) => c.key === prev?.speaker)?.name_tl ?? prev?.speaker;

  const tokenIdx = current
    ? currentTokenIndexAt(currentTime, current.tokens)
    : null;
  const starred = current ? starredTokenOnLine(current.tokens) : null;
  const showMeaning = showAllMeanings || meaningOpen;

  return (
    <div className="flex w-full flex-col items-center gap-2 text-center">
      {prev ? (
        <p className="max-w-[20rem] font-[family-name:var(--font-v2-target)] text-sm text-[var(--color-v2-stage-ink-muted)] opacity-60">
          <span className="me-1 font-[family-name:var(--font-v2-arabic)]">
            {prevName}
          </span>
          <button
            type="button"
            dir="ltr"
            className="inline"
            onClick={() => {
              /* tap handled per word below */
            }}
          >
            {prev.tokens.map((tok, i) => (
              <span
                key={`${tok.start}-${i}`}
                className="cursor-pointer"
                onClick={() => onWordTap(tok.text, prev)}
              >
                {tok.text}
                {i < prev.tokens.length - 1 ? ' ' : ''}
              </span>
            ))}
          </button>
        </p>
      ) : null}

      {current ? (
        <p
          dir="ltr"
          className="max-w-[20rem] font-[family-name:var(--font-v2-target)] text-2xl font-extrabold leading-snug text-[var(--color-v2-stage-ink)]"
        >
          {current.tokens.map((tok, i) => {
            const active = tokenIdx === i;
            return (
              <span
                key={`${tok.start}-${i}`}
                className="cursor-pointer"
                style={
                  active
                    ? {
                        textDecoration: 'underline',
                        textDecorationColor: accent,
                        textDecorationThickness: '3px',
                        textUnderlineOffset: '4px',
                      }
                    : undefined
                }
                onClick={() => onWordTap(tok.text, current)}
              >
                {tok.text}
                {i < current.tokens.length - 1 ? ' ' : ''}
              </span>
            );
          })}
        </p>
      ) : null}

      {current ? (
        <div className="font-[family-name:var(--font-v2-arabic)] text-sm text-[var(--color-v2-stage-ink-muted)]">
          {showMeaning ? (
            <p className="max-w-[18rem] leading-relaxed">{current.ar}</p>
          ) : (
            <button
              type="button"
              className="underline-offset-2 hover:underline"
              onClick={onToggleMeaning}
            >
              المعنى
            </button>
          )}
        </div>
      ) : null}

      {starred ? (
        <div className="mt-1 flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm shadow-[var(--shadow-v2-soft)]">
          <span dir="ltr" className="font-[family-name:var(--font-v2-target)]">
            {starred.text.replace(/[?!.,]+$/u, '')}
          </span>
          {starred.say ? (
            <span className="font-[family-name:var(--font-v2-arabic)] text-[var(--color-v2-stage-ink-muted)]">
              {starred.say}
            </span>
          ) : null}
          {starred.meaning_ar ? (
            <span className="font-[family-name:var(--font-v2-arabic)]">
              {starred.meaning_ar}
            </span>
          ) : null}
          <button
            type="button"
            className="font-[family-name:var(--font-v2-arabic)] text-[var(--color-v2-cast-a)]"
            onClick={() =>
              onAddStarred?.({
                text: starred.text,
                say: starred.say,
                meaning_ar: starred.meaning_ar,
              })
            }
          >
            ضيفها
          </button>
        </div>
      ) : null}
    </div>
  );
}
