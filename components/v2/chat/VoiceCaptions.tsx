'use client';

import type { ChatLine } from '@/lib/v2/chat/parsePtSpans';
import { SpokenText } from './SpokenText';
import type { SpokenRevealCursor } from './ttsPlayback';

type Props = {
  visibleLines: ChatLine[];
  /** Absolute line indexes match the full turn `lines` array. */
  lineOffset?: number;
  spokenReveal?: SpokenRevealCursor;
  revealAll?: boolean;
  onToggleMeaning?: (tl: string, context?: string) => void;
  translations?: Record<string, string>;
  openMeanings?: Record<string, boolean>;
  /** Max caption rows to keep visible (older fade). */
  maxRows?: number;
  showTyping?: boolean;
};

export function VoiceCaptions({
  visibleLines,
  lineOffset = 0,
  spokenReveal = null,
  revealAll = false,
  onToggleMeaning,
  translations,
  openMeanings,
  maxRows = 3,
  showTyping = false,
}: Props) {
  const start = Math.max(0, visibleLines.length - maxRows);
  const shown = visibleLines.slice(start);
  if (shown.length === 0 && !showTyping) return null;

  return (
    <div className="mx-auto flex w-full max-w-[22rem] flex-col items-center gap-3 px-2">
      {shown.map((line, i) => {
        const absoluteIndex = lineOffset + start + i;
        const isCurrent = i === shown.length - 1;
        const fade = !isCurrent;
        return (
          <div
            key={`cap-${absoluteIndex}-${line.text.slice(0, 24)}`}
            className={[
              'flex w-full flex-col items-center gap-1 text-center',
              isCurrent ? 'ft-caption-in' : 'ft-caption-fade',
              fade ? 'opacity-40' : '',
            ].join(' ')}
          >
            <CaptionLine
              line={line}
              lineIndex={absoluteIndex}
              isCurrent={isCurrent}
              spokenReveal={spokenReveal}
              revealAll={revealAll}
              onToggleMeaning={onToggleMeaning}
              translations={translations}
              openMeanings={openMeanings}
            />
          </div>
        );
      })}
      {showTyping ? (
        <p
          dir="rtl"
          className="font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-text-secondary)]"
        >
          بتكتب…
        </p>
      ) : null}
    </div>
  );
}

function CaptionLine({
  line,
  lineIndex,
  isCurrent,
  spokenReveal,
  revealAll,
  onToggleMeaning,
  translations,
  openMeanings,
}: {
  line: ChatLine;
  lineIndex: number;
  isCurrent: boolean;
  spokenReveal: SpokenRevealCursor;
  revealAll: boolean;
  onToggleMeaning?: (tl: string, context?: string) => void;
  translations?: Record<string, string>;
  openMeanings?: Record<string, boolean>;
}) {
  if (line.kind === 'pt') {
    const meaningOpen = Boolean(openMeanings?.[line.text]);
    const meaning =
      meaningOpen && translations?.[line.text]
        ? translations[line.text]
        : undefined;
    return (
      <>
        <div className="flex items-start justify-center gap-1.5">
          <SpokenText
            line={line}
            lineIndex={lineIndex}
            reveal={spokenReveal}
            forceFull={revealAll}
            className={[
              'font-[family-name:var(--font-ft-pt)] leading-snug text-[var(--ft-ink)]',
              isCurrent
                ? 'text-[17px] font-semibold'
                : 'text-[14px] font-medium',
            ].join(' ')}
            dir="ltr"
            ptAsBlock
          />
          {isCurrent && onToggleMeaning ? (
            <button
              type="button"
              onClick={() => onToggleMeaning(line.text, line.text)}
              className={[
                'mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--ft-sage)] hover:bg-[var(--ft-mist)]',
                meaningOpen ? 'bg-[var(--ft-mist)]' : '',
              ].join(' ')}
              aria-label={meaningOpen ? 'اخفِ المعنى' : 'أظهر المعنى'}
            >
              <span className="material-symbols-rounded text-[18px]">
                translate
              </span>
            </button>
          ) : null}
        </div>
        {meaning ? (
          <p
            dir="rtl"
            className="font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]"
          >
            {meaning}
          </p>
        ) : null}
      </>
    );
  }

  return (
    <SpokenText
      line={line}
      lineIndex={lineIndex}
      reveal={spokenReveal}
      forceFull={revealAll}
      onToggleMeaning={onToggleMeaning}
      translations={translations}
      openMeanings={openMeanings}
      className={[
        'font-[family-name:var(--font-ft-ar)] leading-snug text-[var(--ft-text-secondary)]',
        isCurrent ? 'text-[15px]' : 'text-[12px]',
      ].join(' ')}
      dir="rtl"
    />
  );
}
