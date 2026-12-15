'use client';

import type { ReplyChip } from '@/lib/v2/lessonChat';

/** Nour watercolour avatar — SVG placeholder until asset is exported. */
export function NourAvatar({ className }: { className?: string }) {
  return (
    <div
      className={
        className ??
        'h-9 w-9 shrink-0 overflow-hidden rounded-full border border-v2-rule bg-[var(--color-v2-blob-inner-a)] shadow-sm'
      }
      aria-hidden
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/v2/nour-avatar.svg"
        alt=""
        className="h-full w-full object-cover"
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).style.display = 'none';
        }}
      />
    </div>
  );
}

export function TypingIndicator() {
  return (
    <div className="flex items-start gap-2.5">
      <NourAvatar />
      <div className="rounded-2xl rounded-tr-sm border border-v2-primary/10 bg-[var(--color-v2-blob-inner-a)]/70 px-4 py-3">
        <span className="inline-flex gap-1">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-v2-ink-muted" />
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-v2-ink-muted [animation-delay:120ms]" />
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-v2-ink-muted [animation-delay:240ms]" />
        </span>
      </div>
    </div>
  );
}

/** Isolate Latin / Portuguese runs so punctuation stays LTR inside RTL chat. */
function MixedDirText({ text }: { text: string }) {
  const parts = text.split(/([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9\s'’.,!?;:\-…]*)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (!part) return null;
        if (/[A-Za-zÀ-ÿ]/.test(part)) {
          return (
            <span key={i} dir="ltr" className="inline-block">
              {part}
            </span>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </>
  );
}

export function NourBubbleGroup({
  lines,
  showAvatar,
  playingIndex,
}: {
  lines: string[];
  showAvatar: boolean;
  playingIndex?: number;
}) {
  if (!lines.length) return null;
  return (
    <div className="flex max-w-[92%] items-start gap-2.5">
      {showAvatar ? <NourAvatar /> : <div className="h-9 w-9 shrink-0" />}
      <div className="flex max-w-[82%] flex-col gap-1.5">
        {lines.map((text, i) => (
          <div
            key={`${i}-${text.slice(0, 12)}`}
            className="rounded-2xl rounded-tr-sm border border-[color-mix(in_srgb,var(--color-v2-primary)_12%,transparent)] bg-[var(--color-v2-blob-inner-a)]/70 px-4 py-2.5 font-[family-name:var(--font-v2-arabic)] text-[15px] leading-relaxed text-v2-ink shadow-sm"
          >
            <MixedDirText text={text} />
            {playingIndex === i ? (
              <span className="mr-2 inline-block align-middle text-v2-primary">
                ♪
              </span>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

export function LearnerChipBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <div className="rounded-2xl rounded-tl-sm border border-v2-rule bg-white px-4 py-2 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink shadow-[0_2px_8px_rgba(23,31,29,0.03)]">
        {text}
      </div>
    </div>
  );
}

export function LearnerAnswerBubble({
  text,
  result,
  nearMiss,
}: {
  text: string;
  result?: string;
  nearMiss?: boolean;
}) {
  return (
    <div className="flex flex-col items-start gap-1">
      <div
        dir="ltr"
        className="max-w-[85%] rounded-[22px] rounded-bl-[6px] bg-v2-primary px-4 py-3 font-[family-name:var(--font-v2-ui)] text-[15px] text-white shadow-[0_6px_16px_-4px_rgba(0,104,95,0.28)]"
      >
        {text}
      </div>
      {result ? (
        <p
          className={
            nearMiss
              ? 'font-[family-name:var(--font-v2-arabic)] text-sm text-[#b8955a]'
              : 'font-[family-name:var(--font-v2-arabic)] text-sm text-[#006c4f]'
          }
        >
          {result}
        </p>
      ) : null}
    </div>
  );
}

export function ReplyChips({
  chips,
  onPick,
}: {
  chips: ReplyChip[];
  onPick: (chip: ReplyChip) => void;
}) {
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap gap-2 pt-1">
      {chips.map((chip, i) => {
        const primary = i === 0;
        return (
          <button
            key={chip.id}
            type="button"
            onClick={() => onPick(chip)}
            dir={/[A-Za-zÀ-ÿ]/.test(chip.label) ? 'ltr' : undefined}
            className={
              primary
                ? 'rounded-full bg-v2-primary px-4 py-2 font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-white'
                : 'rounded-full border border-v2-rule bg-white px-4 py-1.5 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink hover:border-v2-primary hover:text-v2-primary'
            }
          >
            {chip.label}
          </button>
        );
      })}
    </div>
  );
}
