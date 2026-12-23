'use client';

import { useState, type ReactNode } from 'react';
import { isolatePtInText } from '@/components/v2/ui/isolatePt';
import { playChatTts } from './fetchChatTts';

export type ChatCorrectionData = {
  severity: 'accent' | 'error';
  corrected_tl: string;
  changes: Array<{ from: string; to: string }>;
  note_eg: string;
  ar: string;
  original: string;
};

type Props = {
  data: ChatCorrectionData;
  day: number;
};

function HighlightedCorrected({
  corrected,
  changes,
}: {
  corrected: string;
  changes: Array<{ from: string; to: string }>;
}) {
  if (changes.length === 0) {
    return (
      <span dir="ltr" lang="pt">
        {corrected}
      </span>
    );
  }
  // Simple: show corrected with changed `to` words underlined.
  let remaining = corrected;
  const nodes: ReactNode[] = [];
  changes.forEach((c, i) => {
    if (!c.to) return;
    const idx = remaining.indexOf(c.to);
    if (idx < 0) return;
    if (idx > 0) nodes.push(remaining.slice(0, idx));
    nodes.push(
      <strong
        key={`c-${i}`}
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

export function ChatCorrectionCard({ data, day }: Props) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [reported, setReported] = useState(false);

  if (data.severity === 'accent') {
    const token =
      data.changes[0]?.to || data.corrected_tl.split(/\s+/).find(Boolean) || '';
    return (
      <div className="mt-1.5 max-w-full self-end rounded-2xl bg-[var(--ft-coach)] px-3 py-2 text-start shadow-[var(--ft-shadow-soft)]">
        <p
          dir="rtl"
          className="font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-correction-text)]"
        >
          قولها كده · انتبه للعلامة:{' '}
          <bdi dir="ltr" className="font-bold">
            {token}
          </bdi>
        </p>
        <div className="mt-1.5 flex gap-2">
          <button
            type="button"
            onClick={() => void playChatTts(data.corrected_tl, 'tl')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--ft-sage)] text-white"
            aria-label="سمع"
          >
            <span className="material-symbols-rounded text-[18px]">
              volume_up
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="rounded-full border border-[var(--ft-border)] bg-white px-2.5 py-1 font-[family-name:var(--font-ft-ar)] text-[12px]"
          >
            اعرف أكتر
          </button>
        </div>
        {sheetOpen ? (
          <CorrectionSheet
            data={data}
            day={day}
            reported={reported}
            onReported={() => setReported(true)}
            onClose={() => setSheetOpen(false)}
          />
        ) : null}
      </div>
    );
  }

  return (
    <aside className="mt-1.5 max-w-[min(100%,22rem)] self-end overflow-hidden rounded-2xl bg-[var(--ft-coach)] px-3 py-2.5 shadow-[var(--ft-shadow-soft)]">
      <p
        dir="rtl"
        className="mb-1 font-[family-name:var(--font-ft-ar)] text-[12px] font-semibold text-[var(--ft-correction-text)]"
      >
        قولها كده
      </p>
      <p className="font-[family-name:var(--font-ft-pt)] text-[14px] font-semibold leading-snug text-[var(--ft-ink)]">
        <HighlightedCorrected
          corrected={data.corrected_tl}
          changes={data.changes}
        />
      </p>
      {data.ar ? (
        <p
          dir="rtl"
          className="mt-1 font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]"
        >
          {data.ar}
        </p>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void playChatTts(data.corrected_tl, 'tl')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--ft-sage)] text-white"
          aria-label="سمع التصحيح"
        >
          <span className="material-symbols-rounded text-[18px]">volume_up</span>
        </button>
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className="rounded-full border border-[var(--ft-border)] bg-white px-2.5 py-1 font-[family-name:var(--font-ft-ar)] text-[12px]"
        >
          اعرف أكتر
        </button>
      </div>
      {sheetOpen ? (
        <CorrectionSheet
          data={data}
          day={day}
          reported={reported}
          onReported={() => setReported(true)}
          onClose={() => setSheetOpen(false)}
        />
      ) : null}
    </aside>
  );
}

function CorrectionSheet({
  data,
  day,
  reported,
  onReported,
  onClose,
}: {
  data: ChatCorrectionData;
  day: number;
  reported: boolean;
  onReported: () => void;
  onClose: () => void;
}) {
  async function reportWrong() {
    try {
      await fetch('/api/v2/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          day: day > 0 ? day : 1,
          question_id: `chat_corr:${encodeURIComponent(data.original.slice(0, 40))}`,
          note: `مش صح؟ learner=${data.original} | corrected=${data.corrected_tl}`,
        }),
      });
      onReported();
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/30 p-3 sm:items-center">
      <div
        role="dialog"
        className="max-h-[80vh] w-full max-w-[390px] overflow-y-auto rounded-3xl bg-white p-4 shadow-xl"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2
            dir="rtl"
            className="font-[family-name:var(--font-ft-ar)] text-[16px] font-bold"
          >
            اعرف أكتر
          </h2>
          <button type="button" onClick={onClose} aria-label="قفل">
            <span className="material-symbols-rounded">close</span>
          </button>
        </div>
        <p dir="rtl" className="font-[family-name:var(--font-ft-ar)] text-[13px]">
          ❌ اللي كتبته
        </p>
        <p
          dir="ltr"
          lang="pt"
          className="mt-1 font-[family-name:var(--font-ft-pt)] text-[14px] text-[var(--ft-correction-text)] line-through"
        >
          {data.original}
        </p>
        <p
          dir="rtl"
          className="mt-3 font-[family-name:var(--font-ft-ar)] text-[13px]"
        >
          ✓ الصح
        </p>
        <p
          dir="ltr"
          lang="pt"
          className="mt-1 font-[family-name:var(--font-ft-pt)] text-[15px] font-semibold"
        >
          {data.corrected_tl}
        </p>
        {data.note_eg ? (
          <p
            dir="rtl"
            className="mt-3 rounded-xl bg-[var(--ft-mist)] px-3 py-2 font-[family-name:var(--font-ft-ar)] text-[13px] leading-6"
          >
            {isolatePtInText(data.note_eg)}
          </p>
        ) : null}
        <button
          type="button"
          disabled={reported}
          onClick={() => void reportWrong()}
          className="mt-4 w-full rounded-full border border-[var(--ft-border)] py-2 font-[family-name:var(--font-ft-ar)] text-[13px] disabled:opacity-60"
        >
          {reported ? 'اتبعت ✓' : 'مش صح؟'}
        </button>
      </div>
    </div>
  );
}
