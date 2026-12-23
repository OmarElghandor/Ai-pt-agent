'use client';

import { ConvoLinePlay } from './ConvoLinePlay';
import { isolatePtInText } from '@/components/v2/ui/isolatePt';

/** Free-talk NoteBlock look for Nour Egyptian lines (no AZ avatar). */
export function ConvoNourNote({
  text,
  eyebrow = 'نور',
  /** Hide play for short folded acks inside narration (optional). */
  showPlay = true,
}: {
  text: string;
  eyebrow?: string;
  showPlay?: boolean;
}) {
  if (!text.trim()) return null;
  return (
    <div className="flex w-full flex-col gap-1 self-stretch">
      <p className="px-0.5 font-[family-name:var(--font-ft-ui)] text-[11px] font-semibold text-[var(--ft-text-secondary)]">
        {eyebrow}
      </p>
      <div
        dir="rtl"
        className="flex items-start gap-2 rounded-xl border border-[var(--color-v2-note-border,#d5deda)] bg-[var(--color-v2-note,#d8f2ee)]/90 px-2.5 py-2"
      >
        <div className="min-w-0 flex-1">
          <p className="font-[family-name:var(--font-ft-ar)] text-[13px] leading-snug text-[var(--ft-ink)]">
            {isolatePtInText(text)}
          </p>
        </div>
        {showPlay ? (
          <ConvoLinePlay
            text={text}
            lang="ar"
            label="سمع الملاحظة"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/70 text-[var(--ft-sage)]"
          />
        ) : null}
      </div>
    </div>
  );
}
