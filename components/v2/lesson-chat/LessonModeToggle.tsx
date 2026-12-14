'use client';

import { useRouter } from 'next/navigation';
import { writePlayMode, type PlayMode } from '@/lib/v2/lessonChat';

/** Compact شات | صفحات toggle for page-mode headers. */
export function LessonModeToggle({
  day,
  mode,
}: {
  day: number;
  mode: PlayMode;
}) {
  const router = useRouter();
  return (
    <div className="inline-flex items-center gap-0.5 rounded-full border border-v2-rule bg-v2-card p-0.5 font-[family-name:var(--font-v2-arabic)] text-[11px]">
      <button
        type="button"
        className={
          mode === 'chat'
            ? 'rounded-full bg-v2-primary px-2.5 py-1 font-semibold text-white'
            : 'rounded-full px-2.5 py-1 text-v2-ink-muted'
        }
        onClick={() => {
          writePlayMode('chat');
          router.push(`/day/${day}/chat`);
        }}
      >
        شات
      </button>
      <button
        type="button"
        className={
          mode === 'pages'
            ? 'rounded-full bg-v2-primary px-2.5 py-1 font-semibold text-white'
            : 'rounded-full px-2.5 py-1 text-v2-ink-muted'
        }
        onClick={() => writePlayMode('pages')}
      >
        صفحات
      </button>
    </div>
  );
}
