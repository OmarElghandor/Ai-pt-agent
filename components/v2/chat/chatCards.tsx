'use client';

import type { ReactNode } from 'react';
import { parsePtLine, type ChatSpan } from '@/lib/v2/chat/parsePtSpans';
import { playChatTts } from './ttsPlayback';

export type ChatFixCardData = {
  corrected_tl: string;
  feedback_eg?: string | null;
  original?: string;
};

export type ChatRepeatCardData = {
  target_tl: string;
  changes: Array<{ from: string; to: string }>;
  attempts?: number;
};

export type ChatLeaveChipData = {
  id: 'continue_lesson' | 'pause_lesson';
  label: string;
};

export type ChatBlockCompleteData = {
  stage: number;
  filler_eg: string;
};

export function StageCompleteCard({ stage }: { stage: number }) {
  return (
    <div
      dir="rtl"
      className="flex items-center gap-2 rounded-xl border border-[var(--ft-sage)]/40 bg-[var(--ft-mist,#eef5f1)] px-3 py-2"
    >
      <span aria-hidden>✅</span>
      <p className="font-[family-name:var(--font-ft-ar)] text-[13px] font-semibold text-[var(--ft-ink)]">
        خلصت المرحلة {stage}
      </p>
    </div>
  );
}

export function TaskCard({ task }: { task: string }) {
  const line = parsePtLine(task);
  return (
    <div
      dir="rtl"
      className="mt-1 w-full rounded-xl border border-[var(--ft-sage)]/35 bg-[var(--ft-mist,#eef5f1)] px-3 py-2.5"
    >
      <p className="mb-1 font-[family-name:var(--font-ft-ar)] text-[12px] font-semibold text-[var(--ft-sage)]">
        🎯 جرّب
      </p>
      <p className="font-[family-name:var(--font-ft-ar)] text-[14px] leading-snug text-[var(--ft-ink)]">
        {renderPlainSpans(line.spans)}
      </p>
    </div>
  );
}

function HighlightedTarget({
  corrected,
  changes,
}: {
  corrected: string;
  changes: Array<{ from: string; to: string }>;
}) {
  if (changes.length === 0) {
    return (
      <span dir="ltr" lang="pt" className="font-[family-name:var(--font-ft-pt)]">
        {corrected}
      </span>
    );
  }
  let remaining = corrected;
  const nodes: ReactNode[] = [];
  changes.forEach((c, i) => {
    if (!c.to) return;
    const idx = remaining.indexOf(c.to);
    if (idx < 0) return;
    if (idx > 0) nodes.push(remaining.slice(0, idx));
    nodes.push(
      <strong
        key={`r-${i}`}
        className="font-semibold text-[var(--ft-sage-dark)] underline decoration-[var(--ft-sage)] decoration-2 underline-offset-2"
      >
        {c.to}
      </strong>,
    );
    remaining = remaining.slice(idx + c.to.length);
  });
  if (remaining) nodes.push(remaining);
  return (
    <span dir="ltr" lang="pt" className="font-[family-name:var(--font-ft-pt)]">
      {nodes}
    </span>
  );
}

export function RepeatCard({ repeat }: { repeat: ChatRepeatCardData }) {
  return (
    <div className="mt-1 w-full rounded-xl border border-[var(--ft-sage)]/35 bg-[var(--ft-mist,#eef5f1)] px-3 py-2.5">
      <p
        dir="rtl"
        className="mb-1 font-[family-name:var(--font-ft-ar)] text-[12px] font-semibold text-[var(--ft-sage)]"
      >
        قولها تاني
      </p>
      <p className="text-[15px] leading-snug text-[var(--ft-ink)]">
        <HighlightedTarget
          corrected={repeat.target_tl}
          changes={repeat.changes}
        />
      </p>
      <button
        type="button"
        className="mt-1.5 font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-sage)] underline"
        onClick={() => void playChatTts(repeat.target_tl, 'tl')}
      >
        اسمع
      </button>
    </div>
  );
}

export function LeaveChips({
  chips,
  onLeaveChip,
}: {
  chips: ChatLeaveChipData[];
  onLeaveChip?: (id: ChatLeaveChipData['id']) => void;
}) {
  if (chips.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2" dir="rtl">
      {chips.map((chip) => (
        <button
          key={chip.id}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onLeaveChip?.(chip.id);
          }}
          className="rounded-full border border-[var(--ft-border)] bg-[var(--ft-mist,#eef5f1)] px-3 py-1.5 font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-ink)]"
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}

function renderPlainSpans(spans: ChatSpan[]): ReactNode {
  return spans.map((span, i) => {
    if (span.kind === 'pt') {
      return (
        <span
          key={`s-${i}`}
          dir="ltr"
          lang="pt"
          className="font-[family-name:var(--font-ft-pt)] font-semibold"
          style={{ unicodeBidi: 'isolate' }}
        >
          {span.text}
        </span>
      );
    }
    return <span key={`s-${i}`}>{span.text}</span>;
  });
}
