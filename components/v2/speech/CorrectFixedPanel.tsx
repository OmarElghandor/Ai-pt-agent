'use client';

import { AudioButton } from '@/components/v2/AudioButton';
import { diffWordsForHighlight } from '@/lib/v2/chat/lesson/diffWords';
import { isolatePtInText } from '@/components/v2/ui/isolatePt';

export type CorrectFixedPanelProps = {
  /** Learner transcript / typed answer. */
  learnerText?: string;
  correctedTl: string;
  feedbackEg?: string;
  /** Optional: try again (not required — scene moves on). */
  onRepeat?: () => void;
  /** Prefer engine highlight words when present. */
  highlightWords?: string[];
  className?: string;
};

function HighlightedCorrection({
  learnerText,
  correctedTl,
  highlightWords,
}: {
  learnerText?: string;
  correctedTl: string;
  highlightWords?: string[];
}) {
  const changeTos = new Set(
    (
      highlightWords?.length
        ? highlightWords
        : learnerText
          ? diffWordsForHighlight(learnerText, correctedTl).map((c) => c.to)
          : []
    )
      .map((w) => w.toLowerCase().replace(/[?!.,;:]+$/g, ''))
      .filter(Boolean),
  );
  if (changeTos.size === 0) {
    return (
      <span
        className="font-[family-name:var(--font-v2-target)] text-base font-semibold"
        dir="ltr"
      >
        {correctedTl}
      </span>
    );
  }
  const parts = correctedTl.split(/(\s+)/);
  return (
    <span
      className="font-[family-name:var(--font-v2-target)] text-base font-semibold"
      dir="ltr"
    >
      {parts.map((p, i) => {
        const isSpace = /^\s+$/.test(p);
        if (isSpace) return <span key={i}>{p}</span>;
        const hit = changeTos.has(p.toLowerCase().replace(/[?!.,;:]+$/g, ''));
        return hit ? (
          <mark
            key={i}
            className="rounded bg-v2-success/25 px-0.5 text-v2-success-text"
          >
            {p}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        );
      })}
    </span>
  );
}

/**
 * Emerald pass-with-fix panel (22 §4.3).
 * Learners never see the score number.
 */
export function CorrectFixedPanel({
  learnerText,
  correctedTl,
  feedbackEg,
  onRepeat,
  highlightWords,
  className,
}: CorrectFixedPanelProps) {
  return (
    <div
      className={[
        'flex w-full flex-col gap-2 rounded-[20px] bg-[var(--ft-success-soft)] px-4 py-3 text-[var(--ft-ink)] shadow-[var(--ft-shadow-soft)] ring-1 ring-[var(--ft-sage)]/25',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <p className="font-[family-name:var(--font-ft-ar)] text-sm font-bold text-[var(--ft-sage-dark)]">
        صح ✓
      </p>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-[family-name:var(--font-ft-ar)] text-xs text-[var(--ft-text-secondary)]">
            بس الأحسن تقول:
          </p>
          <HighlightedCorrection
            learnerText={learnerText}
            correctedTl={correctedTl}
            highlightWords={highlightWords}
          />
        </div>
        <AudioButton text={correctedTl} label="اسمع" size="chip" />
      </div>
      {feedbackEg ? (
        <p
          className="font-[family-name:var(--font-ft-ar)] text-xs leading-relaxed text-[var(--ft-ink)]"
          dir="rtl"
        >
          {isolatePtInText(feedbackEg)}
        </p>
      ) : null}
      {onRepeat ? (
        <button
          type="button"
          onClick={onRepeat}
          className="self-start font-[family-name:var(--font-ft-ar)] text-xs font-semibold text-[var(--ft-sage)] underline-offset-2 hover:underline"
        >
          قولها تاني
        </button>
      ) : null}
    </div>
  );
}

export type ScoreFeedbackPanelProps = {
  verdict: 'correct' | 'correct_fixed' | 'wrong' | 'unclear';
  learnerText?: string;
  correctedTl?: string;
  feedbackEg?: string;
  onRepeat?: () => void;
};

/** Pass / fix / wrong feedback for lesson speaking (and similar). */
export function ScoreFeedbackPanel({
  verdict,
  learnerText,
  correctedTl,
  feedbackEg,
  onRepeat,
}: ScoreFeedbackPanelProps) {
  if (verdict === 'correct') {
    return (
      <div className="rounded-v2-bubble border border-v2-success/30 bg-v2-success-panel px-4 py-3 font-[family-name:var(--font-v2-arabic)] text-sm font-bold text-v2-success-text">
        صح ✓
      </div>
    );
  }
  if (verdict === 'correct_fixed' && correctedTl) {
    return (
      <CorrectFixedPanel
        learnerText={learnerText}
        correctedTl={correctedTl}
        feedbackEg={feedbackEg}
        onRepeat={onRepeat}
      />
    );
  }
  if (verdict === 'unclear') {
    return (
      <div className="rounded-v2-bubble border border-v2-line bg-v2-panel px-4 py-3 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink">
        {feedbackEg ?? 'مش متأكد، جرّب تاني'}
      </div>
    );
  }
  return (
    <div className="rounded-v2-bubble border border-v2-warning/40 bg-v2-warning-panel px-4 py-3 text-v2-warning-text">
      <p className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold">
        قربت — جرّب تاني
      </p>
      {feedbackEg ? (
        <p className="mt-1 font-[family-name:var(--font-v2-arabic)] text-xs" dir="rtl">
          {isolatePtInText(feedbackEg)}
        </p>
      ) : null}
      {correctedTl ? (
        <p
          className="mt-2 font-[family-name:var(--font-v2-target)] text-sm font-medium"
          dir="ltr"
        >
          {correctedTl}
        </p>
      ) : null}
    </div>
  );
}
