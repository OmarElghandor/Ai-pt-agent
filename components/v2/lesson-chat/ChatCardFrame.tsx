'use client';

import type { ReactNode } from 'react';

/** Shared rounded white card frame for embedded page-mode players in chat. */
export function ChatCardFrame({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={[
        'min-w-0 w-full max-w-full overflow-hidden rounded-[28px] border border-v2-rule bg-white shadow-[0_8px_24px_-4px_rgba(23,31,29,0.05)]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </div>
  );
}
