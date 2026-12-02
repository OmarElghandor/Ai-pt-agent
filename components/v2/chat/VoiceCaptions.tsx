'use client';

import type { ChatLine } from '@/lib/v2/chat/parsePtSpans';

type CaptionEntry = {
  key: string;
  pt: string | null;
  eg: string | null;
};

function lineToCaption(line: ChatLine, index: number): CaptionEntry {
  if (line.kind === 'pt') {
    return {
      key: `pt-${index}-${line.text.slice(0, 24)}`,
      pt: line.text,
      eg: null,
    };
  }
  const eg = line.spans
    .map((s) => s.text)
    .join('')
    .trim();
  return {
    key: `eg-${index}-${line.text.slice(0, 24)}`,
    pt: null,
    eg: eg || line.text,
  };
}

/** Pair consecutive PT + EG teacher note into one caption row when possible. */
function buildCaptionRows(lines: ChatLine[]): CaptionEntry[] {
  const rows: CaptionEntry[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.kind === 'pt') {
      const next = lines[i + 1];
      if (next && next.kind === 'eg') {
        const eg = next.spans
          .map((s) => s.text)
          .join('')
          .trim();
        rows.push({
          key: `pair-${i}-${line.text.slice(0, 20)}`,
          pt: line.text,
          eg: eg || next.text,
        });
        i += 1;
      } else {
        rows.push(lineToCaption(line, i));
      }
    } else {
      rows.push(lineToCaption(line, i));
    }
  }
  return rows;
}

type Props = {
  visibleLines: ChatLine[];
  onTapTranslate?: (tl: string, context?: string) => void;
  translations?: Record<string, string>;
  /** Max caption rows to keep visible (older fade). */
  maxRows?: number;
};

export function VoiceCaptions({
  visibleLines,
  onTapTranslate,
  translations,
  maxRows = 3,
}: Props) {
  const rows = buildCaptionRows(visibleLines);
  const shown = rows.slice(-maxRows);
  if (shown.length === 0) return null;

  return (
    <div className="mx-auto flex w-full max-w-[22rem] flex-col items-center gap-3 px-2">
      {shown.map((row, i) => {
        const isCurrent = i === shown.length - 1;
        const fade = !isCurrent;
        return (
          <div
            key={row.key}
            className={[
              'flex w-full flex-col items-center gap-1 text-center',
              isCurrent ? 'ft-caption-in' : 'ft-caption-fade',
              fade ? 'opacity-40' : '',
            ].join(' ')}
          >
            {row.pt ? (
              <div className="flex items-start justify-center gap-1.5">
                <p
                  dir="ltr"
                  lang="pt"
                  className={[
                    'font-[family-name:var(--font-ft-pt)] leading-snug text-[var(--ft-ink)]',
                    isCurrent
                      ? 'text-[17px] font-semibold'
                      : 'text-[14px] font-medium',
                  ].join(' ')}
                >
                  {row.pt}
                </p>
                {isCurrent && onTapTranslate ? (
                  <button
                    type="button"
                    onClick={() => onTapTranslate(row.pt!, row.pt!)}
                    className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--ft-sage)] hover:bg-[var(--ft-mist)]"
                    aria-label="معناها؟"
                  >
                    <span className="material-symbols-rounded text-[18px]">
                      translate
                    </span>
                  </button>
                ) : null}
              </div>
            ) : null}
            {row.eg ? (
              <p
                dir="rtl"
                className={[
                  'font-[family-name:var(--font-ft-ar)] leading-snug text-[var(--ft-text-secondary)]',
                  isCurrent && row.pt ? 'text-[13px]' : isCurrent ? 'text-[15px]' : 'text-[12px]',
                ].join(' ')}
              >
                {row.eg}
              </p>
            ) : null}
            {row.pt && translations?.[row.pt] ? (
              <p
                dir="rtl"
                className="font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]"
              >
                {translations[row.pt]}
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
