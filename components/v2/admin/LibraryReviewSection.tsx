'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  arDigits,
  LEVEL_LABEL,
  LibraryErrorCard,
  STATUS_LABEL_AR,
} from '@/components/v2/admin/libraryAdminUi';

type Props = {
  slug: string;
  tokensReady: boolean;
  onStagesChange?: () => void;
};

type ReviewView = {
  target_level: number;
  measured_level: number;
  measured_score: {
    sentence_length: number;
    out_of_1000_share: number;
    tenses: string[];
    turns: number;
  };
  moments: { id: string; eg: string; covered: boolean; line_numbers: number[] }[];
  lines: {
    tl: string;
    tl_f?: string;
    ar: string;
    speaker: string;
    moment?: string;
    hand_edited?: boolean;
  }[];
  notes: { after_line: number; eg: { text: string }[] }[];
  stages: { review: { status: string; stale?: boolean; stale_reason?: string } };
  intro_eg?: string;
  title_ar?: string;
  title_tl?: string;
  layout?: string;
  reopen_lines?: number[];
};

function ScoreBar({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = Math.min(100, Math.round((value / Math.max(max, 1)) * 100));
  return (
    <div className="space-y-0.5">
      <div className="flex justify-between text-xs text-v2-ink-muted">
        <span>{label}</span>
        <span dir="ltr">{value}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-v2-line">
        <div
          className="h-full rounded-full bg-v2-primary"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function LibraryReviewSection({
  slug,
  tokensReady,
  onStagesChange,
}: Props) {
  const [view, setView] = useState<ReviewView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [editForm, setEditForm] = useState({
    tl: '',
    tl_f: '',
    ar: '',
    speaker: '',
  });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/v2/admin/library/episodes/${slug}/review`);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    setView((await res.json()) as ReviewView);
    setError(null);
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    const res = await fetch(`/api/v2/admin/library/episodes/${slug}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    setBusy(false);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    await load();
    onStagesChange?.();
  }

  function speakLine(text: string) {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'pt-PT';
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  }

  if (!tokensReady) {
    return (
      <section
        id="stage-review"
        className="rounded-v2-card border border-v2-line bg-v2-paper p-4 opacity-60"
      >
        <h2 className="text-lg font-medium text-v2-ink">المراجعة</h2>
        <p className="text-sm text-v2-ink-muted">حلّل الكلمات الأول.</p>
      </section>
    );
  }

  const reopen =
    view?.reopen_lines ??
    view?.lines
      .map((l, i) => (l.hand_edited ? i : -1))
      .filter((i) => i >= 0) ??
    [];

  return (
    <section
      id="stage-review"
      className="space-y-4 rounded-v2-card border border-v2-line bg-v2-card p-4 shadow-v2-soft"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-medium text-v2-ink">المراجعة</h2>
        <span className="text-xs text-v2-ink-muted">
          {STATUS_LABEL_AR[view?.stages.review.status ?? ''] ??
            view?.stages.review.status}
          {view?.stages.review.stale ? ' · مفتوحة تاني' : ''}
        </span>
      </div>

      {error ? (
        <LibraryErrorCard message={error} onRetry={() => void load()} />
      ) : null}

      {view ? (
        <>
          <div className="rounded-v2-row border border-v2-line bg-v2-paper p-3 space-y-3">
            <p className="text-sm">
              المستهدف: <strong>{LEVEL_LABEL[view.target_level]}</strong>
              {' · '}
              المقاس: <strong>{LEVEL_LABEL[view.measured_level]}</strong>
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <ScoreBar
                label="طول الجملة"
                value={view.measured_score.sentence_length}
                max={20}
              />
              <ScoreBar
                label="خارج الـ1000 %"
                value={Math.round(view.measured_score.out_of_1000_share * 100)}
                max={100}
              />
              <ScoreBar
                label="لفات"
                value={view.measured_score.turns}
                max={40}
              />
              <div className="text-xs text-v2-ink-muted">
                أزمنة:{' '}
                <span dir="ltr">
                  {view.measured_score.tenses.join(', ') || '—'}
                </span>
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              className="rounded-v2-chip border border-v2-line px-3 py-1 text-sm"
              onClick={() => void post({ action: 'accept_level' })}
            >
              اقبل المستوى المقاس
            </button>
          </div>

          <div className="space-y-2 text-sm">
            <p className="font-medium">تغطية اللحظات</p>
            {view.moments.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center gap-2 rounded-v2-row border border-v2-line px-2 py-1.5"
              >
                <span className={m.covered ? 'text-v2-success-text' : 'text-v2-attention'}>
                  {m.covered ? '✓' : 'ناقصة'}
                </span>
                <span className="flex-1">{m.eg}</span>
                {m.covered ? (
                  <span className="text-xs text-v2-ink-muted">
                    أسطر {m.line_numbers.map((n) => arDigits(n)).join('، ')}
                  </span>
                ) : (
                  <a
                    href="#stage-script"
                    className="text-xs text-v2-primary underline"
                  >
                    اكتبها تاني
                  </a>
                )}
              </div>
            ))}
          </div>

          {reopen.length > 0 ? (
            <p className="rounded-v2-row border border-v2-attention bg-v2-attention/15 px-3 py-2 text-sm">
              سطور اتعدّلت ومحتاجة مراجعة تاني:{' '}
              {reopen.map((n) => arDigits(n + 1)).join('، ')}
            </p>
          ) : null}

          <div className="space-y-3">
            <p className="font-medium text-sm">وضع القراءة</p>
            {view.intro_eg ? (
              <p className="text-sm text-v2-ink-muted">{view.intro_eg}</p>
            ) : null}
            {view.lines.map((line, i) => (
              <div
                key={i}
                className={`rounded-v2-row border p-3 space-y-1 ${
                  view.layout === 'stage'
                    ? 'border-v2-primary/30 bg-v2-primary-tint/30'
                    : 'border-v2-line bg-v2-paper'
                }`}
              >
                <div className="flex flex-wrap gap-2 text-xs text-v2-ink-muted">
                  <span className="rounded-v2-chip bg-v2-primary-tint px-2 py-0.5 text-v2-primary">
                    {line.speaker}
                  </span>
                  <button
                    type="button"
                    className="text-v2-primary underline"
                    onClick={() => speakLine(line.tl)}
                  >
                    اسمع
                  </button>
                  <button
                    type="button"
                    className="text-v2-primary underline"
                    onClick={() => {
                      setEditIdx(i);
                      setEditForm({
                        tl: line.tl,
                        tl_f: line.tl_f ?? '',
                        ar: line.ar,
                        speaker: line.speaker,
                      });
                    }}
                  >
                    عدّل
                  </button>
                </div>
                <p
                  dir="ltr"
                  className="text-start font-[family-name:var(--font-v2-target)]"
                >
                  {line.tl}
                </p>
                <p className="text-sm text-v2-ink-muted">{line.ar}</p>
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={busy || view.stages.review.status === 'approved'}
            className="rounded-v2-chip bg-v2-action px-4 py-2 text-sm text-white disabled:opacity-40"
            onClick={() => void post({ action: 'approve' })}
          >
            اعتمد المراجعة
          </button>
        </>
      ) : (
        <div className="h-24 animate-pulse rounded-v2-row bg-v2-line/40" />
      )}

      {editIdx !== null ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-md space-y-2 rounded-v2-card border border-v2-line bg-v2-card p-4">
            <h3 className="font-medium">تعديل السطر {arDigits(editIdx + 1)}</h3>
            {(['tl', 'tl_f', 'ar', 'speaker'] as const).map((k) => (
              <label key={k} className="block text-sm">
                {k}
                <input
                  dir={k === 'ar' ? undefined : 'ltr'}
                  value={editForm[k]}
                  onChange={(e) =>
                    setEditForm((f) => ({ ...f, [k]: e.target.value }))
                  }
                  className="mt-1 w-full rounded border border-v2-line px-2 py-1"
                />
              </label>
            ))}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                className="rounded-v2-chip bg-v2-action px-3 py-1 text-white"
                onClick={() => {
                  void post({
                    action: 'edit_line',
                    line_index: editIdx,
                    ...editForm,
                  }).then(() => setEditIdx(null));
                }}
              >
                احفظ
              </button>
              <button
                type="button"
                className="rounded-v2-chip border border-v2-line px-3 py-1"
                onClick={() => setEditIdx(null)}
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
