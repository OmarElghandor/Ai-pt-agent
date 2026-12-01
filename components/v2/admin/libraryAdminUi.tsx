'use client';

/** Shared chrome bits for library admin (14g §0). */

export const LEVEL_LABEL: Record<number, string> = {
  1: 'سهل جداً',
  2: 'سهل',
  3: 'متوسط',
  4: 'أصعب شوية',
  5: 'صعب',
};

export const STAGE_LABEL_AR: Record<string, string> = {
  brief: 'البريف',
  script: 'السكريبت',
  tokens: 'الكلمات',
  review: 'المراجعة',
  voices: 'الأصوات',
  audio: 'الصوت',
  images: 'الصور',
  publish: 'النشر',
};

export const STATUS_LABEL_AR: Record<string, string> = {
  none: 'لسه',
  draft: 'مسودة',
  approved: 'معتمد',
  generating: 'بيتولّد',
  ready: 'جاهز',
  failed: 'فشل',
  open: 'مفتوح',
  missing: 'ناقص',
  ok: 'تمام',
  estimated: 'متحسب',
  building: 'بيتبني',
  partial: 'جزئي',
  queued: 'في الطابور',
  published: 'منشور',
  hidden: 'مخفي',
};

export const BUCKET_LABEL: Record<string, string> = {
  needs_review: 'محتاجة مراجعة',
  needs_audio: 'مستنية أصوات',
  ready_to_publish: 'جاهزة للنشر',
  published: 'منشورة',
};

export function stageDotClass(status: string, stale: boolean): string {
  if (status === 'failed') return 'bg-[var(--color-v2-danger)]';
  if (stale) return 'bg-v2-attention ring-2 ring-v2-attention/60';
  if (['approved', 'ready', 'ok', 'published'].includes(status)) {
    return 'bg-[var(--color-v2-success)]';
  }
  if (['generating', 'building', 'queued', 'estimated', 'partial'].includes(status)) {
    return 'bg-v2-primary';
  }
  if (status === 'missing' || status === 'open' || status === 'draft') {
    return 'bg-v2-attention/70';
  }
  return 'bg-v2-line';
}

export function arDigits(n: number | string): string {
  return String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

export function relativeTimeAr(iso: string | null): string {
  if (!iso) return '—';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '—';
  const sec = Math.round((Date.now() - then) / 1000);
  if (sec < 60) return 'دلوقتي';
  if (sec < 3600) return `من ${arDigits(Math.floor(sec / 60))} د`;
  if (sec < 86400) return `من ${arDigits(Math.floor(sec / 3600))} س`;
  if (sec < 86400 * 7) return `من ${arDigits(Math.floor(sec / 86400))} يوم`;
  return new Date(iso).toLocaleDateString('ar-EG');
}

export function LibraryErrorCard({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-v2-row border border-v2-attention bg-v2-attention/15 px-3 py-3 text-sm text-v2-ink">
      <p>{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 text-sm text-v2-primary underline"
        >
          حاول تاني
        </button>
      ) : null}
    </div>
  );
}

export function LibrarySkeletonRows({ rows = 5, cols = 8 }: { rows?: number; cols?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, i) => (
        <tr key={i} className="border-t border-v2-line">
          {Array.from({ length: cols }, (_, j) => (
            <td key={j} className="px-3 py-3">
              <div className="h-4 w-full animate-pulse rounded bg-v2-line/60" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function StageDots({
  stages,
  labels = STAGE_LABEL_AR,
}: {
  stages: Record<string, { status: string; stale: boolean }>;
  labels?: Record<string, string>;
}) {
  const order = [
    'brief',
    'script',
    'tokens',
    'review',
    'voices',
    'audio',
    'images',
    'publish',
  ];
  return (
    <div className="flex items-center gap-1" aria-label="المراحل">
      {order.map((s) => {
        const st = stages[s] ?? { status: 'none', stale: false };
        const title = `${labels[s] ?? s}: ${STATUS_LABEL_AR[st.status] ?? st.status}${
          st.stale ? ' · محتاج يتعمل تاني' : ''
        }`;
        return (
          <span
            key={s}
            title={title}
            className={`inline-block h-2.5 w-2.5 rounded-full ${stageDotClass(
              st.status,
              st.stale,
            )}`}
          />
        );
      })}
    </div>
  );
}
