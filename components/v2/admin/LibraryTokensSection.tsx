'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  arDigits,
  LibraryErrorCard,
  STATUS_LABEL_AR,
} from '@/components/v2/admin/libraryAdminUi';

type Token = {
  surface: string;
  lemma: string;
  pos: string;
  meaning_ar: string;
  say?: string;
  tense?: string;
  person?: string;
  flagged?: boolean;
  chunk_id?: string | null;
  hand_edited?: boolean;
  key?: boolean;
};

type LineRow = { line_index: number; tl: string; tokens: Token[] };

type Props = {
  slug: string;
  scriptReady: boolean;
  onStagesChange?: () => void;
};

const STAR_MAX = 5;

export default function LibraryTokensSection({
  slug,
  scriptReady,
  onStagesChange,
}: Props) {
  const [lines, setLines] = useState<LineRow[]>([]);
  const [status, setStatus] = useState('none');
  const [jobStatus, setJobStatus] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [selected, setSelected] = useState<{
    line: number;
    token: number;
  } | null>(null);
  const [draft, setDraft] = useState<Partial<Token>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/v2/admin/library/episodes/${slug}/tokens`);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    const json = (await res.json()) as {
      stages: { tokens: { status: string } };
      lines: LineRow[];
      job: { id: string; status: string } | null;
    };
    setLines(json.lines);
    setStatus(json.stages.tokens.status);
    setJobStatus(json.job?.status ?? null);
    setJobId(json.job?.id ?? null);
    setError(null);
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  const running =
    busy || jobStatus === 'queued' || jobStatus === 'running' || status === 'generating';

  useEffect(() => {
    if (!running || !jobId) return;
    const t = setInterval(async () => {
      const res = await fetch(`/api/v2/admin/library/jobs/${jobId}`);
      if (!res.ok) return;
      const json = (await res.json()) as { job: { status: string } };
      if (json.job.status === 'done' || json.job.status === 'failed') {
        setBusy(false);
        await load();
        onStagesChange?.();
      }
    }, 1500);
    return () => clearInterval(t);
  }, [running, jobId, load, onStagesChange]);

  const starCount = useMemo(
    () =>
      lines.reduce(
        (n, line) => n + line.tokens.filter((t) => t.key).length,
        0,
      ),
    [lines],
  );

  async function analyse() {
    if (running) return;
    setBusy(true);
    const res = await fetch(`/api/v2/admin/library/episodes/${slug}/tokens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (res.status === 409) {
      setBusy(false);
      setError('فيه شغل شغال على الكلمات دلوقتي');
      return;
    }
    if (!res.ok) {
      setBusy(false);
      setError(await res.text());
      return;
    }
    await load();
  }

  async function saveEdit() {
    if (!selected) return;
    const res = await fetch(`/api/v2/admin/library/episodes/${slug}/tokens`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        line_index: selected.line,
        action: {
          type: 'edit',
          token_index: selected.token,
          lemma: draft.lemma,
          meaning_ar: draft.meaning_ar,
          say: draft.say,
          tense: draft.tense,
          person: draft.person,
          pos: draft.pos,
        },
      }),
    });
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    setSelected(null);
    await load();
  }

  async function mergeWithNext() {
    if (!selected) return;
    await fetch(`/api/v2/admin/library/episodes/${slug}/tokens`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        line_index: selected.line,
        action: {
          type: 'merge',
          from: selected.token,
          to: selected.token + 1,
        },
      }),
    });
    setSelected(null);
    await load();
  }

  async function splitSelectedChunk() {
    if (!selected) return;
    const tok = lines.find((l) => l.line_index === selected.line)?.tokens[
      selected.token
    ];
    if (!tok?.chunk_id) return;
    await fetch(`/api/v2/admin/library/episodes/${slug}/tokens`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        line_index: selected.line,
        action: { type: 'split', chunk_id: tok.chunk_id },
      }),
    });
    setSelected(null);
    await load();
  }

  async function toggleStar() {
    if (!selected) return;
    const tok = lines.find((l) => l.line_index === selected.line)?.tokens[
      selected.token
    ];
    if (!tok) return;
    if (!tok.key && starCount >= STAR_MAX) {
      setError(`الحد الأقصى ${arDigits(STAR_MAX)} نجوم في الحلقة`);
      return;
    }
    await fetch(`/api/v2/admin/library/episodes/${slug}/tokens`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        line_index: selected.line,
        action: {
          type: 'star',
          token_index: selected.token,
          key: !tok.key,
        },
      }),
    });
    await load();
  }

  const selTok =
    selected && lines.find((l) => l.line_index === selected.line)?.tokens[selected.token];

  return (
    <section
      id="stage-tokens"
      className="space-y-4 rounded-v2-card border border-v2-line bg-v2-card p-4 shadow-v2-soft"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-medium text-v2-ink">الكلمات</h2>
        <div className="flex items-center gap-3 text-xs text-v2-ink-muted">
          <span>
            ★ {arDigits(starCount)} / {arDigits(STAR_MAX)}
          </span>
          <span>{STATUS_LABEL_AR[status] ?? status}</span>
        </div>
      </div>

      {!scriptReady ? (
        <p className="text-sm text-v2-ink-muted">ولّد السكريبت الأول.</p>
      ) : (
        <button
          type="button"
          disabled={running}
          onClick={() => void analyse()}
          className="rounded-v2-chip bg-v2-action px-4 py-2 text-sm text-white disabled:opacity-40"
        >
          {running ? 'بيحلّل…' : 'حلّل الكلمات'}
        </button>
      )}

      {error ? (
        <LibraryErrorCard message={error} onRetry={() => void load()} />
      ) : null}

      <div className="space-y-4">
        {lines.map((line) => (
          <div key={line.line_index} className="space-y-2 border-b border-v2-line pb-3">
            <p
              dir="ltr"
              className="text-start text-sm text-v2-ink-muted font-[family-name:var(--font-v2-target)]"
            >
              {arDigits(line.line_index + 1)}. {line.tl}
            </p>
            <div className="relative flex flex-wrap gap-1" dir="ltr">
              {line.tokens.map((tok, ti) => (
                <button
                  key={ti}
                  type="button"
                  onClick={() => {
                    setSelected({ line: line.line_index, token: ti });
                    setDraft({ ...tok });
                  }}
                  className={`relative rounded-v2-chip border px-2 py-1 text-sm ${
                    tok.flagged
                      ? 'border-v2-attention bg-v2-attention/20 text-v2-ink'
                      : 'border-v2-line bg-v2-paper text-v2-ink'
                  } ${tok.chunk_id ? 'ring-1 ring-v2-primary' : ''} ${
                    tok.key ? 'bg-[var(--color-v2-blob-inner-a)]' : ''
                  }`}
                >
                  {tok.key ? '★ ' : ''}
                  {tok.surface}
                  {tok.hand_edited ? (
                    <span className="absolute -end-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-v2-primary" />
                  ) : null}
                </button>
              ))}

              {selected?.line === line.line_index && selTok ? (
                <div className="absolute start-0 top-full z-10 mt-1 w-72 rounded-v2-card border border-v2-line bg-v2-card p-3 text-start shadow-v2-soft">
                  <p
                    dir="ltr"
                    className="mb-2 font-[family-name:var(--font-v2-target)] text-base font-medium"
                  >
                    {selTok.surface}
                  </p>
                  <label className="mb-1 block text-xs">
                    lemma
                    <input
                      dir="ltr"
                      value={draft.lemma ?? ''}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, lemma: e.target.value }))
                      }
                      className="mt-0.5 w-full rounded border border-v2-line px-2 py-1 text-sm"
                    />
                  </label>
                  <label className="mb-1 block text-xs">
                    POS
                    <input
                      dir="ltr"
                      value={draft.pos ?? ''}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, pos: e.target.value }))
                      }
                      className="mt-0.5 w-full rounded border border-v2-line px-2 py-1 text-sm"
                    />
                  </label>
                  <label className="mb-1 block text-xs">
                    المعنى في السياق
                    <input
                      value={draft.meaning_ar ?? ''}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, meaning_ar: e.target.value }))
                      }
                      className="mt-0.5 w-full rounded border border-v2-line px-2 py-1 text-sm"
                    />
                  </label>
                  <div className="mb-1 grid grid-cols-2 gap-1">
                    <label className="block text-xs">
                      tense
                      <input
                        dir="ltr"
                        value={draft.tense ?? ''}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, tense: e.target.value }))
                        }
                        className="mt-0.5 w-full rounded border border-v2-line px-2 py-1 text-sm"
                      />
                    </label>
                    <label className="block text-xs">
                      person
                      <input
                        dir="ltr"
                        value={draft.person ?? ''}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, person: e.target.value }))
                        }
                        className="mt-0.5 w-full rounded border border-v2-line px-2 py-1 text-sm"
                      />
                    </label>
                  </div>
                  <label className="mb-2 block text-xs">
                    say
                    <input
                      dir="ltr"
                      value={draft.say ?? ''}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, say: e.target.value }))
                      }
                      className="mt-0.5 w-full rounded border border-v2-line px-2 py-1 text-sm"
                    />
                  </label>
                  {selTok.chunk_id ? (
                    <p className="mb-2 text-xs text-v2-ink-muted">
                      chunk · {selTok.chunk_id}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      className="rounded-v2-chip bg-v2-action px-2 py-1 text-xs text-white"
                      onClick={() => void saveEdit()}
                    >
                      حفظ
                    </button>
                    <button
                      type="button"
                      className="rounded-v2-chip border border-v2-line px-2 py-1 text-xs"
                      onClick={() => void toggleStar()}
                    >
                      {selTok.key ? 'شيل ★' : '★'}
                    </button>
                    <button
                      type="button"
                      className="rounded-v2-chip border border-v2-line px-2 py-1 text-xs"
                      onClick={() => void mergeWithNext()}
                    >
                      دمج مع اللي بعده
                    </button>
                    {selTok.chunk_id ? (
                      <button
                        type="button"
                        className="rounded-v2-chip border border-v2-line px-2 py-1 text-xs"
                        onClick={() => void splitSelectedChunk()}
                      >
                        فك الـ chunk
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="rounded-v2-chip border border-v2-line px-2 py-1 text-xs"
                      onClick={() => setSelected(null)}
                    >
                      قفل
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
