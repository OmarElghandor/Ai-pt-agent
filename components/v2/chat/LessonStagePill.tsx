'use client';

type Props = {
  /** 1-based stage / block number. */
  stage: number;
  /** 0-based current task index (0–2). */
  taskIndex: number;
  /** Total tasks in the block (usually 3). */
  taskCount?: number;
};

export function LessonStagePill({
  stage,
  taskIndex,
  taskCount = 3,
}: Props) {
  const filled = Math.min(taskCount, Math.max(0, taskIndex + 1));
  return (
    <div
      dir="rtl"
      className="inline-flex items-center gap-2 rounded-full border border-[var(--ft-border)] bg-white px-3 py-1.5 shadow-sm"
      aria-label={`التقدم: ${filled} من ${taskCount}`}
    >
      <span className="font-[family-name:var(--font-ft-ar)] text-[12px] font-semibold text-[var(--ft-sage)]">
        المرحلة {stage}
      </span>
      <span className="flex items-center gap-1" aria-hidden>
        {Array.from({ length: taskCount }, (_, i) => (
          <span
            key={i}
            className={[
              'h-1.5 w-1.5 rounded-full',
              i < filled ? 'bg-[var(--ft-sage)]' : 'bg-[var(--ft-border)]',
            ].join(' ')}
          />
        ))}
      </span>
    </div>
  );
}
