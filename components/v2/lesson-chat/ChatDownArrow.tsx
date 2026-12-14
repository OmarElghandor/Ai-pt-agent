'use client';

type Props = {
  dimmed?: boolean;
  onClick: () => void;
  label?: string;
};

/** In-flow next control under the current chat turn (§12.2 / C1.5). */
export function ChatDownArrow({
  dimmed = false,
  onClick,
  label = 'التالي',
}: Props) {
  return (
    <div className="flex justify-center px-1 pt-2">
      <button
        type="button"
        aria-label={label}
        aria-disabled={dimmed}
        disabled={dimmed}
        onClick={onClick}
        className={[
          'inline-flex min-h-11 w-full max-w-xs items-center justify-center gap-2 rounded-full px-5 py-2.5 font-[family-name:var(--font-v2-arabic)] text-sm font-semibold transition',
          dimmed
            ? 'cursor-not-allowed bg-v2-ink-muted/25 text-v2-ink-muted opacity-60'
            : 'bg-v2-action text-white shadow-[0_8px_24px_rgba(6,31,28,0.14)] hover:brightness-105 active:scale-[0.98]',
        ].join(' ')}
      >
        <span aria-hidden>↓</span>
        {label}
      </button>
    </div>
  );
}
