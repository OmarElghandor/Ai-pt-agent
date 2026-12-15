'use client';

import Link from 'next/link';
import { AudioButton } from '@/components/v2/AudioButton';
import type { Item } from '@/lib/v2/content/items';
import { cloudinaryDisplayUrl } from '@/lib/v2/images/cloudinaryUrl';

function itemImageUrl(item: Item | null | undefined): string | null {
  if (!item) return null;
  const aspect = item.type === 'phrase' ? '4:3' : '1:1';
  const any = item as { image?: { url?: string }; media?: { image?: string } };
  if (any.image?.url) {
    return cloudinaryDisplayUrl(any.image.url, { aspect, width: 720 });
  }
  if (typeof any.media?.image === 'string' && any.media.image.startsWith('http')) {
    return cloudinaryDisplayUrl(any.media.image, { aspect, width: 720 });
  }
  return null;
}

function itemTl(item: Item | undefined): string {
  return item && 'tl' in item ? String(item.tl) : '';
}

export function CollapsedItemRow({
  item,
  onExpand,
}: {
  item: Item;
  onExpand: () => void;
}) {
  const url = itemImageUrl(item);
  const ar = 'ar' in item ? String(item.ar ?? '') : '';
  return (
    <button
      type="button"
      onClick={onExpand}
      className="flex w-full items-center justify-between gap-2 rounded-full border border-v2-rule/60 bg-white px-4 py-2 text-start text-v2-ink-muted transition-colors hover:border-v2-primary/50"
    >
      <div className="flex min-w-0 items-center gap-2">
        {url ? (
          <div className="h-8 w-8 shrink-0 overflow-hidden rounded-full bg-v2-paper">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="" className="h-full w-full object-cover" />
          </div>
        ) : (
          <span className="h-2 w-2 shrink-0 rounded-full bg-v2-primary" />
        )}
        <span
          dir="ltr"
          className="truncate font-[family-name:var(--font-v2-display)] text-sm font-medium text-v2-ink"
        >
          {itemTl(item)}
        </span>
        {ar ? (
          <>
            <span className="text-v2-ink-muted">·</span>
            <span className="truncate font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
              {ar}
            </span>
          </>
        ) : null}
      </div>
      <span className="flex shrink-0 items-center gap-1">
        <AudioButton text={itemTl(item)} lang="pt" size="chip" />
        <span className="text-v2-ink-muted" aria-hidden>
          ⌄
        </span>
      </span>
    </button>
  );
}

export function EndSummaryCard({
  day,
  words,
  tomorrowEg,
  learnerName,
}: {
  day: number;
  words: Array<{ tl: string; url?: string | null }>;
  tomorrowEg?: string;
  learnerName?: string | null;
}) {
  const name = learnerName?.trim();
  return (
    <div className="space-y-4 rounded-[28px] border border-v2-rule bg-white p-4 shadow-[0_8px_24px_rgba(6,31,28,0.06)]">
      {name ? (
        <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink">
          خلصت يا {name}! النهارده كان يوم حلو.
        </p>
      ) : null}
      <h3 className="font-[family-name:var(--font-v2-arabic)] text-lg font-semibold text-v2-ink">
        النهارده اتعلمت
      </h3>
      <div className="flex flex-wrap gap-2">
        {words.slice(0, 8).map((w) => (
          <span
            key={w.tl}
            dir="ltr"
            className="inline-flex items-center gap-1 rounded-full border border-v2-rule px-2 py-1 font-[family-name:var(--font-v2-ui)] text-xs"
          >
            {w.tl}
          </span>
        ))}
      </div>
      <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-[#006c4f]">
        اتضافوا لكروتك ✓
      </p>
      {tomorrowEg ? (
        <div className="rounded-2xl border border-dashed border-v2-rule bg-v2-paper px-3 py-3 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink">
          <span className="text-v2-ink-muted">بكرة · </span>
          {tomorrowEg}
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <Link
          href="/cards/review"
          className="block rounded-full border border-v2-primary py-3 text-center font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-v2-primary"
        >
          راجع الكلمات تاني
        </Link>
        <Link
          href={`/day/${day}`}
          className="block rounded-full bg-v2-primary py-3 text-center font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-white"
        >
          رجوع للمسار
        </Link>
      </div>
    </div>
  );
}
