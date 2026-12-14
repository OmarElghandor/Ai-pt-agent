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
        'min-w-0 w-full overflow-hidden rounded-[28px] border border-v2-rule bg-white shadow-[0_8px_24px_rgba(6,31,28,0.06)]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </div>
  );
}
