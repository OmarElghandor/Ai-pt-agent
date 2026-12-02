'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  arDigits,
  LibraryErrorCard,
  STATUS_LABEL_AR,
} from '@/components/v2/admin/libraryAdminUi';
import { lineAnchor, warningAnchor } from '@/lib/v2/library/scriptChecks';

type StageState = { status: string; stale?: boolean; stale_reason?: string };

type Line = {
  speaker: string;
  tl: string;
  tl_f?: string;
  ar: string;
  scene: number;
  moment: string;
  beat?: number;
  delivery?: string;
  cut?: boolean;
  backchannel?: boolean;
  audio_stale?: boolean;
};

type Note = {
  after_line: number;
  eg: { text: string; lang?: string }[];
  focus?: string[];
};

type Warning = {
  code: string;
  message: string;
  line_index?: number;
  moment_id?: string;
};

type ScriptView = {
  brief_status: string;
  stages: { script: StageState };
  title_tl: string | null;
  title_ar: string | null;
  format?: string | null;
  hook_line?: number | null;
  layout?: string | null;
  lines: Line[];
  notes: Note[];
  warnings: Warning[];
  script_failure: {
    raw_failed?: { attempt: number; raw: string; errors: { message: string }[] }[];
  } | null;
  estimate: {
    model: string;
    input_tokens: number;
    output_tokens: number;
    usd?: number;
  };
  job: { id: string; status: string; kind: string; error: string | null } | null;
};

type Props = {
  slug: string;
  briefApproved: boolean;
  onStagesChange?: () => void;
};

function noteText(n: Note): string {
  return (n.eg ?? []).map((s) => s.text).join('');
}

function speak(text: string) {
  if (typeof window === 'undefined' || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'pt-PT';
  window.speechSynthesis.speak(u);
}

export default function LibraryScriptSection({
  slug,
  briefApproved,
  onStagesChange,
}: Props) {
  const [view, setView] = useState<ScriptView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rawOpen, setRawOpen] = useState(false);
  const [warningsOnly, setWarningsOnly] = useState(false);
  const [editLine, setEditLine] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<Partial<Line>>({});
  const [rewriteFor, setRewriteFor] = useState<
    | { mode: 'line'; line_index: number }
    | { mode: 'moment'; moment_id: string }
    | null
  >(null);
  const [instruction, setInstruction] = useState('');

  const load = useCallback(async () => {
    const res = await fetch(`/api/v2/admin/library/episodes/${slug}/script`);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    setView((await res.json()) as ScriptView);
    setError(null);
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  const running =
    busy ||
    view?.job?.status === 'queued' ||
    view?.job?.status === 'running' ||
    view?.stages.script.status === 'generating';

  useEffect(() => {
    if (!running || !view?.job?.id) return;
    const id = view.job.id;
    const t = setInterval(async () => {
      const res = await fetch(`/api/v2/admin/library/jobs/${id}`);
      if (!res.ok) return;
      const json = (await res.json()) as { job: { status: string } };
      if (json.job.status === 'done' || json.job.status === 'failed') {
        setBusy(false);
        await load();
        onStagesChange?.();
      }
    }, 1500);
    return () => clearInterval(t);
  }, [running, view?.job?.id, load, onStagesChange]);

  async function generate(force: boolean) {
    if (running) return;
    if (
      force &&
      !window.confirm(
        'هيتولد السكريبت من أول وجديد — الكلمات والصوت والمراجعة هيبقوا stale. كمّل؟',
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    const res = await fetch(
      `/api/v2/admin/library/episodes/${slug}/script/generate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force }),
      },
    );
    if (res.status === 409) {
      setBusy(false);
      setError('فيه شغل شغال على السكريبت دلوقتي');
      return;
    }
    if (!res.ok) {
      setBusy(false);
      setError(await res.text());
      return;
    }
    await load();
  }

  async function rewrite() {
    if (!rewriteFor || running) return;
    setBusy(true);
    setError(null);
    const res = await fetch(
      `/api/v2/admin/library/episodes/${slug}/script/rewrite`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...rewriteFor,
          instruction: instruction.trim() || undefined,
        }),
      },
    );
    if (res.status === 409) {
      setBusy(false);
      setError('فيه شغل شغال على السكريبت دلوقتي');
      return;
    }
    if (!res.ok) {
      setBusy(false);
      setError(await res.text());
      return;
    }
    setRewriteFor(null);
    setInstruction('');
    await load();
  }

  async function setHook(i: number) {
    await fetch(`/api/v2/admin/library/episodes/${slug}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hook_line: i }),
    });
    await load();
  }

  async function saveLineEdit(i: number) {
    const res = await fetch(`/api/v2/admin/library/episodes/${slug}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'edit_line',
        line_index: i,
        tl: editDraft.tl,
        tl_f: editDraft.tl_f,
        ar: editDraft.ar,
        speaker: editDraft.speaker,
      }),
    });
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    setEditLine(null);
    setEditDraft({});
    await load();
    onStagesChange?.();
  }

  const warnByLine = useMemo(() => {
    const m = new Map<number, Warning[]>();
    for (const w of view?.warnings ?? []) {
      if (typeof w.line_index !== 'number') continue;
      const list = m.get(w.line_index) ?? [];
      list.push(w);
      m.set(w.line_index, list);
    }
    return m;
  }, [view?.warnings]);

  const estimateLine = view
    ? `${view.estimate.model} · ~${view.estimate.input_tokens + view.estimate.output_tokens} توكن${
        view.estimate.usd != null ? ` · ~$${view.estimate.usd.toFixed(2)}` : ''
      }`
    : '';

  const hasScript = (view?.lines?.length ?? 0) > 0;
  const notesByAfter = new Map<number, Note[]>();
  for (const n of view?.notes ?? []) {
    const list = notesByAfter.get(n.after_line) ?? [];
    list.push(n);
    notesByAfter.set(n.after_line, list);
  }

  const moments = [
    ...new Set((view?.lines ?? []).map((l) => l.moment).filter(Boolean)),
  ];

  return (
    <section
      id="stage-script"
      className="space-y-4 rounded-v2-card border border-v2-line bg-v2-card p-4 shadow-v2-soft"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-medium text-v2-ink">السكريبت</h2>
        <span className="rounded-v2-chip border border-v2-line px-2 py-0.5 text-xs text-v2-ink-muted">
          {STATUS_LABEL_AR[view?.stages.script.status ?? ''] ??
            view?.stages.script.status ??
            '…'}
          {view?.stages.script.stale ? ' · محتاج تاني' : ''}
        </span>
      </div>

      {!briefApproved ? (
        <p className="text-sm text-v2-ink-muted">اعتمد البريف الأول عشان تولّد السكريبت.</p>
      ) : !hasScript ? (
        <div className="space-y-1">
          <button
            type="button"
            disabled={running}
            onClick={() => void generate(false)}
            className="rounded-v2-chip bg-v2-action px-4 py-2 text-sm text-white disabled:opacity-40"
          >
            {running ? 'بيشتغل…' : 'ولّد السكريبت'}
          </button>
          {estimateLine ? (
            <p className="text-xs text-v2-ink-muted">{estimateLine}</p>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={running}
            onClick={() => {
              const mid = moments[0];
              if (mid) setRewriteFor({ mode: 'moment', moment_id: mid });
            }}
            className="rounded-v2-chip border border-v2-line px-3 py-1.5 text-sm disabled:opacity-40"
          >
            اكتب اللحظة دي تاني
          </button>
          <button
            type="button"
            disabled={running}
            onClick={() => void generate(true)}
            className="rounded-v2-chip border border-v2-attention px-3 py-1.5 text-sm text-v2-attention disabled:opacity-40"
          >
            ولّد السكريبت كله تاني
          </button>
          <label className="flex items-center gap-1.5 text-sm text-v2-ink-muted">
            <input
              type="checkbox"
              checked={warningsOnly}
              onChange={(e) => setWarningsOnly(e.target.checked)}
            />
            السطور اللي فيها تحذيرات
          </label>
          {running ? (
            <span className="text-xs text-v2-primary">شغال…</span>
          ) : null}
        </div>
      )}

      {error ? (
        <LibraryErrorCard message={error} onRetry={() => void load()} />
      ) : null}

      {view?.stages.script.stale ? (
        <p className="rounded-v2-row border border-v2-attention bg-v2-attention/15 px-3 py-2 text-sm">
          {view.stages.script.stale_reason ?? 'السكريبت محتاج يتعمل تاني'}
        </p>
      ) : null}

      {view?.script_failure?.raw_failed?.length ? (
        <div className="rounded-v2-row border border-[var(--color-v2-danger)]/40 bg-v2-paper p-3 text-sm">
          <p className="font-medium text-v2-ink">الناتج الخام</p>
          <button
            type="button"
            className="mt-1 text-v2-primary underline"
            onClick={() => setRawOpen((v) => !v)}
          >
            {rawOpen ? 'اخفي' : 'اعرض'}
          </button>
          {rawOpen ? (
            <pre
              dir="ltr"
              className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded bg-v2-paper-deep p-2 text-start text-xs"
            >
              {view.script_failure.raw_failed
                .map((a) => `--- attempt ${a.attempt} ---\n${a.raw}`)
                .join('\n\n')}
            </pre>
          ) : null}
        </div>
      ) : null}

      {hasScript ? (
        <div className="space-y-2">
          {view!.lines.map((line, i) => {
            const lineWarns = warnByLine.get(i) ?? [];
            if (warningsOnly && lineWarns.length === 0) return null;
            const isHook = view!.hook_line === i;
            const editing = editLine === i;
            return (
              <div key={i}>
                <div
                  id={lineAnchor(i)}
                  className="group scroll-mt-28 space-y-1 rounded-v2-row border border-transparent px-2 py-2 hover:border-v2-line hover:bg-v2-paper/60"
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs text-v2-ink-muted">
                    <span className="tabular-nums">{arDigits(i + 1)}</span>
                    <span className="rounded-v2-chip bg-v2-primary-tint px-2 py-0.5 text-v2-primary">
                      {line.speaker}
                    </span>
                    {line.beat != null ? (
                      <span>beat {arDigits(line.beat)}</span>
                    ) : (
                      <span>مشهد {arDigits(line.scene)}</span>
                    )}
                    {line.moment ? (
                      <span className="rounded-v2-chip border border-v2-line px-2 py-0.5">
                        {line.moment}
                      </span>
                    ) : null}
                    {line.delivery && line.delivery !== 'neutral' ? (
                      <span className="rounded-v2-chip bg-v2-note px-2 py-0.5">
                        {line.delivery}
                      </span>
                    ) : null}
                    {line.cut ? <span title="قطع">✂</span> : null}
                    {line.backchannel ? <span title="backchannel">↩</span> : null}
                    <button
                      type="button"
                      title="hook"
                      className={`ms-auto text-base ${isHook ? 'text-v2-attention' : 'text-v2-ink-muted'}`}
                      onClick={() => void setHook(i)}
                    >
                      {isHook ? '★' : '☆'}
                    </button>
                    <div className="hidden gap-2 group-hover:flex">
                      <button
                        type="button"
                        className="text-v2-primary underline"
                        onClick={() => {
                          setEditLine(i);
                          setEditDraft({ ...line });
                        }}
                      >
                        تعديل
                      </button>
                      <button
                        type="button"
                        disabled={running}
                        className="text-v2-primary underline disabled:opacity-40"
                        onClick={() =>
                          setRewriteFor({ mode: 'line', line_index: i })
                        }
                      >
                        اكتب السطر ده تاني
                      </button>
                      <button
                        type="button"
                        className="text-v2-primary underline"
                        onClick={() => speak(line.tl)}
                      >
                        اسمع
                      </button>
                    </div>
                  </div>

                  {editing ? (
                    <div className="space-y-2 rounded-v2-row border border-v2-line bg-v2-paper p-2">
                      <input
                        dir="ltr"
                        value={editDraft.tl ?? ''}
                        onChange={(e) =>
                          setEditDraft((d) => ({ ...d, tl: e.target.value }))
                        }
                        className="w-full rounded border border-v2-line px-2 py-1 font-[family-name:var(--font-v2-target)]"
                      />
                      <input
                        dir="ltr"
                        value={editDraft.tl_f ?? ''}
                        placeholder="tl_f"
                        onChange={(e) =>
                          setEditDraft((d) => ({ ...d, tl_f: e.target.value }))
                        }
                        className="w-full rounded border border-v2-line px-2 py-1 font-[family-name:var(--font-v2-target)]"
                      />
                      <input
                        value={editDraft.ar ?? ''}
                        onChange={(e) =>
                          setEditDraft((d) => ({ ...d, ar: e.target.value }))
                        }
                        className="w-full rounded border border-v2-line px-2 py-1"
                      />
                      <div className="flex flex-wrap gap-2">
                        <input
                          value={editDraft.speaker ?? ''}
                          onChange={(e) =>
                            setEditDraft((d) => ({
                              ...d,
                              speaker: e.target.value,
                            }))
                          }
                          className="rounded border border-v2-line px-2 py-1"
                          placeholder="speaker"
                        />
                        <input
                          value={editDraft.delivery ?? ''}
                          onChange={(e) =>
                            setEditDraft((d) => ({
                              ...d,
                              delivery: e.target.value,
                            }))
                          }
                          className="rounded border border-v2-line px-2 py-1"
                          placeholder="delivery"
                          dir="ltr"
                        />
                        <button
                          type="button"
                          className="rounded-v2-chip bg-v2-action px-3 py-1 text-sm text-white"
                          onClick={() => void saveLineEdit(i)}
                        >
                          حفظ
                        </button>
                        <button
                          type="button"
                          className="rounded-v2-chip border border-v2-line px-3 py-1 text-sm"
                          onClick={() => setEditLine(null)}
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p
                        dir="ltr"
                        className="text-start font-[family-name:var(--font-v2-target)] text-base text-v2-ink"
                      >
                        {line.tl}
                      </p>
                      {line.tl_f && line.tl_f !== line.tl ? (
                        <p
                          dir="ltr"
                          className="text-start text-sm text-v2-ink-muted font-[family-name:var(--font-v2-target)]"
                        >
                          {line.tl_f}
                        </p>
                      ) : null}
                      <p className="text-sm text-v2-ink-muted">{line.ar}</p>
                    </>
                  )}

                  {lineWarns.map((w, wi) => (
                    <p key={wi} className="text-xs text-v2-attention">
                      {w.message}
                    </p>
                  ))}
                </div>

                {(notesByAfter.get(i) ?? []).map((n, ni) => (
                  <div
                    key={ni}
                    className="my-1 rounded-v2-row border border-v2-note-border bg-v2-note px-3 py-2 text-sm text-v2-ink"
                  >
                    {noteText(n)}
                  </div>
                ))}
              </div>
            );
          })}

          {moments.length > 1 ? (
            <div className="flex flex-wrap gap-2 pt-2">
              {moments.map((mid) => (
                <button
                  key={mid}
                  type="button"
                  disabled={running}
                  className="rounded-v2-chip border border-v2-line px-3 py-1 text-xs disabled:opacity-40"
                  onClick={() =>
                    setRewriteFor({ mode: 'moment', moment_id: mid })
                  }
                >
                  لحظة · {mid}
                </button>
              ))}
            </div>
          ) : null}

          {(view?.warnings?.length ?? 0) > 0 ? (
            <div className="space-y-1 rounded-v2-row border border-v2-line bg-v2-paper p-3">
              <p className="text-sm font-medium">كل التحذيرات</p>
              <ul className="space-y-1 text-sm">
                {view!.warnings.map((w, i) => {
                  const href = warningAnchor(w);
                  return (
                    <li key={`${w.code}-${i}`}>
                      {href ? (
                        <a href={href} className="text-v2-primary underline">
                          {w.message}
                        </a>
                      ) : (
                        <span>{w.message}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {rewriteFor ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-4 sm:items-center">
          <div className="w-full max-w-md space-y-3 rounded-v2-card border border-v2-line bg-v2-card p-4">
            <h3 className="text-base font-medium text-v2-ink">
              {rewriteFor.mode === 'line'
                ? `اكتب السطر ${arDigits(rewriteFor.line_index + 1)} تاني`
                : `اكتب اللحظة تاني`}
            </h3>
            {rewriteFor.mode === 'moment' && moments.length > 1 ? (
              <select
                value={rewriteFor.moment_id}
                onChange={(e) =>
                  setRewriteFor({ mode: 'moment', moment_id: e.target.value })
                }
                className="w-full rounded-v2-row border border-v2-line px-3 py-2 text-sm"
              >
                {moments.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            ) : null}
            <label className="block space-y-1 text-sm">
              <span className="text-v2-ink-muted">تعليمات (اختياري)</span>
              <textarea
                rows={3}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                className="w-full rounded-v2-row border border-v2-line bg-v2-paper px-3 py-2"
              />
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={running}
                onClick={() => void rewrite()}
                className="rounded-v2-chip bg-v2-action px-4 py-2 text-sm text-white disabled:opacity-40"
              >
                ولّد
              </button>
              <button
                type="button"
                onClick={() => {
                  setRewriteFor(null);
                  setInstruction('');
                }}
                className="rounded-v2-chip border border-v2-line px-4 py-2 text-sm"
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
