import { twoFillFractions } from '@/lib/v2/progress/weekHomeUi';

export function WeekProgressBar({
  total,
  studied,
  mastered,
  className = '',
}: {
  total: number;
  studied: number;
  mastered: number;
  className?: string;
}) {
  const { mastered: m, studiedOnly: s } = twoFillFractions({
    total,
    studied,
    mastered,
  });
  return (
    <div
      className={`flex h-1.5 w-full overflow-hidden rounded-full bg-v2-paper-deep ${className}`}
      role="img"
      aria-label={`درستها ${studied} · اتحفظت ${mastered} من ${total}`}
    >
      {m > 0 ? (
        <div
          className="h-full bg-v2-primary"
          style={{ width: `${m * 100}%` }}
        />
      ) : null}
      {s > 0 ? (
        <div
          className="h-full bg-v2-primary-fixed"
          style={{ width: `${s * 100}%` }}
        />
      ) : null}
    </div>
  );
}
