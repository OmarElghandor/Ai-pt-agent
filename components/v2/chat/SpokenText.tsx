'use client';

import type { ReactNode } from 'react';
import type { ChatLine, ChatSpan } from '@/lib/v2/chat/parsePtSpans';
import { splitDisplayWords } from '@/lib/v2/chat/wordTimings';
import type { SpokenRevealCursor } from './streamAudioPipeline';

export const PLAYING_WORD =
  'rounded-sm bg-[var(--color-v2-attention,#f5e6c8)]/70 ring-1 ring-[var(--color-v2-attention,#e8c96a)]/50';

export type SpokenTextProps = {
  line: ChatLine;
  lineIndex: number;
  reveal: SpokenRevealCursor;
  /** When true, ignore reveal cursor and show the full line. */
  forceFull?: boolean;
  onToggleMeaning?: (tl: string, context?: string) => void;
  translations?: Record<string, string>;
  openMeanings?: Record<string, boolean>;
  /** Wrapper class for the outer paragraph/div. */
  className?: string;
  dir?: 'ltr' | 'rtl';
  /** Render mode for PT-only lines. */
  ptAsBlock?: boolean;
};

function meaningFor(
  tl: string,
  translations?: Record<string, string>,
  openMeanings?: Record<string, boolean>,
): string | undefined {
  if (!openMeanings?.[tl]) return undefined;
  return translations?.[tl];
}

/**
 * How much of a span should be visible given the reveal cursor.
 * Returns { wordThrough, wordCurrent, visible }.
 */
export function spanRevealState(
  lineIndex: number,
  spanIndex: number,
  reveal: SpokenRevealCursor,
  forceFull?: boolean,
): {
  visible: boolean;
  showAllWords: boolean;
  wordThrough: number;
  wordCurrent: number;
} {
  if (forceFull || reveal?.showAll) {
    return {
      visible: true,
      showAllWords: true,
      wordThrough: Number.MAX_SAFE_INTEGER,
      wordCurrent: -1,
    };
  }
  if (!reveal || reveal.lineIndex < 0) {
    // No cursor yet: hide (waiting for speak start). Caller usually gates the line.
    return {
      visible: false,
      showAllWords: false,
      wordThrough: -1,
      wordCurrent: -1,
    };
  }

  // Completed earlier lines: full.
  if (lineIndex < reveal.lineIndex) {
    return {
      visible: true,
      showAllWords: true,
      wordThrough: Number.MAX_SAFE_INTEGER,
      wordCurrent: -1,
    };
  }

  // Future lines shouldn't be in the DOM yet, but be safe.
  if (lineIndex > reveal.lineIndex) {
    return {
      visible: false,
      showAllWords: false,
      wordThrough: -1,
      wordCurrent: -1,
    };
  }

  // Same line.
  if (spanIndex < reveal.spanIndex) {
    return {
      visible: true,
      showAllWords: true,
      wordThrough: Number.MAX_SAFE_INTEGER,
      wordCurrent: -1,
    };
  }
  if (spanIndex > reveal.spanIndex) {
    return {
      visible: false,
      showAllWords: false,
      wordThrough: -1,
      wordCurrent: -1,
    };
  }

  // Active span.
  return {
    visible: true,
    showAllWords: false,
    wordThrough: reveal.wordThrough,
    wordCurrent: reveal.wordCurrent,
  };
}

function WordRun({
  text,
  wordThrough,
  wordCurrent,
  showAllWords,
  playingClassName = PLAYING_WORD,
}: {
  text: string;
  wordThrough: number;
  wordCurrent: number;
  showAllWords: boolean;
  playingClassName?: string;
}) {
  const words = splitDisplayWords(text);
  if (showAllWords || wordThrough >= Number.MAX_SAFE_INTEGER / 2) {
    return <>{text}</>;
  }
  if (wordThrough < 0) return null;

  return (
    <>
      {words.map((w, i) => {
        if (i > wordThrough) return null;
        const playing = i === wordCurrent;
        return (
          <span key={`w-${i}`} className={playing ? playingClassName : undefined}>
            {w}
          </span>
        );
      })}
    </>
  );
}

function PtSpanButton({
  text,
  context,
  onToggleMeaning,
  meaning,
  children,
  playingClass,
}: {
  text: string;
  context?: string;
  onToggleMeaning?: (tl: string, context?: string) => void;
  meaning?: string;
  children: ReactNode;
  playingClass?: string;
}) {
  if (!onToggleMeaning) {
    return (
      <span
        dir="ltr"
        lang="pt"
        className={['mx-0.5 inline font-semibold text-[var(--ft-ink)]', playingClass]
          .filter(Boolean)
          .join(' ')}
        style={{ unicodeBidi: 'isolate' }}
      >
        {children}
      </span>
    );
  }
  return (
    <span className="inline">
      <button
        type="button"
        dir="ltr"
        lang="pt"
        onClick={(e) => {
          e.stopPropagation();
          onToggleMeaning(text, context ?? text);
        }}
        className={[
          'mx-0.5 inline font-semibold text-[var(--ft-ink)] underline decoration-[var(--ft-sage)]/40 underline-offset-2',
          playingClass ?? '',
        ].join(' ')}
        style={{ unicodeBidi: 'isolate' }}
        aria-label={meaning ? 'اخفِ المعنى' : 'أظهر المعنى'}
      >
        {children}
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

function renderSpanWords(
  span: ChatSpan,
  state: ReturnType<typeof spanRevealState>,
  opts: {
    onToggleMeaning?: (tl: string, context?: string) => void;
    translations?: Record<string, string>;
    openMeanings?: Record<string, boolean>;
    lineContext?: string;
  },
): ReactNode {
  if (!state.visible) return null;

  const body = (
    <WordRun
      text={span.text}
      wordThrough={state.wordThrough}
      wordCurrent={state.wordCurrent}
      showAllWords={state.showAllWords}
    />
  );

  if (span.kind === 'pt') {
    // When partially revealing a PT span, don't put the whole button highlight —
    // WordRun highlights the current word.
    return (
      <PtSpanButton
        text={span.text}
        context={opts.lineContext}
        onToggleMeaning={opts.onToggleMeaning}
        meaning={meaningFor(span.text, opts.translations, opts.openMeanings)}
      >
        {body}
      </PtSpanButton>
    );
  }

  return <span>{body}</span>;
}

/**
 * Progressive spoken text for one chat line (chat bubbles + voice captions).
 */
export function SpokenText({
  line,
  lineIndex,
  reveal,
  forceFull = false,
  onToggleMeaning,
  translations,
  openMeanings,
  className,
  dir,
  ptAsBlock = false,
}: SpokenTextProps) {
  const lineContext =
    line.spans
      .filter((s) => s.kind === 'pt')
      .map((s) => s.text)
      .join(' ')
      .trim() || line.text;

  const full =
    forceFull ||
    reveal?.showAll ||
    (reveal != null && lineIndex < reveal.lineIndex) ||
    (reveal != null &&
      lineIndex === reveal.lineIndex &&
      reveal.spanIndex >= Number.MAX_SAFE_INTEGER / 2);

  if (line.kind === 'pt' && ptAsBlock) {
    const state = spanRevealState(lineIndex, 0, reveal, forceFull || full);
    if (!state.visible && !forceFull && !full) return null;
    const meaning = meaningFor(line.text, translations, openMeanings);
    return (
      <div className={className} dir={dir ?? 'ltr'} lang="pt">
        <WordRun
          text={line.text}
          wordThrough={state.wordThrough}
          wordCurrent={state.wordCurrent}
          showAllWords={state.showAllWords || full}
        />
        {meaning ? (
          <p
            dir="rtl"
            className="mt-1 font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]"
          >
            {meaning}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <span className={className} dir={dir}>
      {line.spans.map((span, si) => {
        const state = spanRevealState(lineIndex, si, reveal, forceFull || full);
        return (
          <span key={`sp-${si}`}>
            {renderSpanWords(span, state, {
              onToggleMeaning,
              translations,
              openMeanings,
              lineContext,
            })}
          </span>
        );
      })}
    </span>
  );
}
