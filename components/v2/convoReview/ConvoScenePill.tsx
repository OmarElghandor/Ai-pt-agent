'use client';

/** FreeTalk mist topic chip — header or in-thread scene change. */
export function ConvoScenePill({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  return (
    <span
      className={[
        'max-w-full truncate rounded-[var(--ft-radius-control)] bg-[var(--ft-mist)]/50 px-3 py-1 font-[family-name:var(--font-ft-ar)] text-[11px] font-semibold text-[var(--ft-ink)]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {label}
    </span>
  );
}
