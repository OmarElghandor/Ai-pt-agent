'use client';

import type { ChatLine } from '@/lib/v2/chat/parsePtSpans';
import type { PlayingSegment } from './ttsPlayback';

const PLAYING_SPAN =
  'rounded-sm bg-[var(--color-v2-attention,#f5e6c8)]/70 ring-1 ring-[var(--color-v2-attention,#e8c96a)]/50';

type Props = {
  visibleLines: ChatLine[];
  /** Absolute line indexes match the full turn `lines` array. */
  lineOffset?: number;
  playingSegment?: PlayingSegment;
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
  playingSegment = null,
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
              playingSegment={playingSegment}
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
  playingSegment,
  onToggleMeaning,
  translations,
  openMeanings,
}: {
  line: ChatLine;
  lineIndex: number;
  isCurrent: boolean;
  playingSegment: PlayingSegment;
  onToggleMeaning?: (tl: string, context?: string) => void;
  translations?: Record<string, string>;
  openMeanings?: Record<string, boolean>;
}) {
  if (line.kind === 'pt') {
    const playing = playingSegment?.lineIndex === lineIndex;
    const meaningOpen = Boolean(openMeanings?.[line.text]);
    const meaning =
      meaningOpen && translations?.[line.text]
        ? translations[line.text]
        : undefined;
    return (
      <>
        <div className="flex items-start justify-center gap-1.5">
          <p
            dir="ltr"
            lang="pt"
            className={[
              'font-[family-name:var(--font-ft-pt)] leading-snug text-[var(--ft-ink)]',
              isCurrent
                ? 'text-[17px] font-semibold'
                : 'text-[14px] font-medium',
              playing ? PLAYING_SPAN : '',
            ].join(' ')}
          >
            {line.text}
          </p>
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

  // Mixed / Egyptian: render spans so the playing segment can highlight.
  return (
    <p
      dir="rtl"
      className={[
        'font-[family-name:var(--font-ft-ar)] leading-snug text-[var(--ft-text-secondary)]',
        isCurrent ? 'text-[15px]' : 'text-[12px]',
      ].join(' ')}
    >
      {line.spans.map((span, si) => {
        const playing =
          playingSegment?.lineIndex === lineIndex &&
          playingSegment.spanIndex === si;
        if (span.kind === 'pt') {
          const meaningOpen = Boolean(openMeanings?.[span.text]);
          const meaning =
            meaningOpen && translations?.[span.text]
              ? translations[span.text]
              : undefined;
          return (
            <span key={`s-${si}`} className="inline">
              <button
                type="button"
                dir="ltr"
                lang="pt"
                onClick={() => onToggleMeaning?.(span.text, line.text)}
                className={[
                  'mx-0.5 inline font-semibold text-[var(--ft-ink)] underline decoration-[var(--ft-sage)]/40 underline-offset-2',
                  playing ? PLAYING_SPAN : '',
                ].join(' ')}
                style={{ unicodeBidi: 'isolate' }}
                aria-label={meaningOpen ? 'اخفِ المعنى' : 'أظهر المعنى'}
              >
                {span.text}
              </button>
              {meaning ? (
                <span
                  dir="rtl"
                  className="ms-0.5 font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]"
                >
                  ({meaning})
                </span>
              ) : null}
            </span>
          );
        }
        return (
          <span
            key={`s-${si}`}
            className={playing ? PLAYING_SPAN : undefined}
          >
            {span.text}
          </span>
        );
      })}
    </p>
  );
}
