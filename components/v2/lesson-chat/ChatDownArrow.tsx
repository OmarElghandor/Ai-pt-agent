'use client';

import { Icon } from '@/components/v2/Icon';

type Props = {
  dimmed?: boolean;
  onClick: () => void;
  label?: string;
  /** When true, absolute-position as the shell FAB (Stitch 56px round). */
  floating?: boolean;
};

/** §12.2 / C1.5 — floating 56px teal down-arrow in the 390 shell. */
export function ChatDownArrow({
  dimmed = false,
  onClick,
  label = 'التالي',
  floating = true,
}: Props) {
  const button = (
    <button
      type="button"
      aria-label={label}
      aria-disabled={dimmed}
      disabled={dimmed}
      onClick={onClick}
      className={[
        'flex h-14 w-14 items-center justify-center rounded-full transition-all duration-200',
        dimmed
          ? 'cursor-not-allowed bg-v2-ink-muted/25 text-v2-ink-muted opacity-60'
          : 'bg-v2-primary text-white shadow-[0_12px_32px_-8px_rgba(0,104,95,0.35)] hover:brightness-105 active:scale-95',
      ].join(' ')}
    >
      <Icon name="arrow_downward" size={24} />
    </button>
  );

  if (!floating) {
    return <div className="flex justify-center px-1 pt-2">{button}</div>;
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-6 z-30 flex justify-center">
      <div className="pointer-events-auto">{button}</div>
    </div>
  );
}
