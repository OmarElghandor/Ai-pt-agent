import type { BubbleTone } from './CharacterBubble';
import {
  CorrectionHint,
  type CorrectionHintData,
} from './CorrectionHint';

type Props = {
  tl: string;
  /** Ignored — Calm Kit is the only bubble tone. */
  tone?: BubbleTone;
  /** Soft draft look (text-mode preview). */
  draft?: boolean;
  /** Turn failed — show resend affordance. */
  failed?: boolean;
  onResend?: () => void;
  correction?: CorrectionHintData | null;
  onAddCard?: (data: CorrectionHintData) => void;
};

export function LearnerBubble({
  tl,
  draft,
  failed,
  onResend,
  correction,
  onAddCard,
}: Props) {
  const resend =
    failed && onResend ? (
      <button
        type="button"
        onClick={onResend}
        className="mt-1 font-[family-name:var(--font-ft-ar)] text-[12px] font-semibold text-[var(--ft-moss)] underline-offset-2 hover:underline"
      >
        ابعت تاني
      </button>
    ) : null;

  return (
    <div className="flex w-fit min-w-[9rem] max-w-[85%] shrink-0 flex-col items-end self-end">
      <div
        className={[
          'w-max min-w-[9rem] max-w-full rounded-[20px] rounded-se-md px-3.5 py-2.5 shadow-[var(--ft-shadow-soft)]',
          draft
            ? 'bg-[var(--ft-success-soft)] text-[var(--ft-ink)] ring-1 ring-[var(--ft-border)]'
            : failed
              ? 'bg-[var(--ft-sage)]/70 text-[var(--ft-on-sage)] ring-1 ring-[var(--ft-border)]'
              : 'bg-[var(--ft-sage)] text-[var(--ft-on-sage)]',
        ].join(' ')}
      >
        {draft ? (
          <p className="mb-1 font-[family-name:var(--font-ft-ar)] text-[10px] font-medium text-[var(--ft-text-secondary)]">
            مسوّدة ردّك بالكتابة
          </p>
        ) : null}
        <p
          dir="ltr"
          lang="pt"
          className={[
            'text-start font-[family-name:var(--font-ft-pt)] text-[15px] font-semibold leading-snug',
            // Short answers: keep one line (avoid «é» / «conta» / «?» stacked)
            tl.trim().length <= 28 ? 'whitespace-nowrap' : 'whitespace-normal',
          ].join(' ')}
        >
          {tl}
        </p>
      </div>
      {resend}
      {correction ? (
        <CorrectionHint data={correction} onAddCard={onAddCard} />
      ) : null}
    </div>
  );
}
