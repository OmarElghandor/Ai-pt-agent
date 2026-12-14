'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { ChatScript, ChatScriptLine } from '@/lib/v2/lessonChat';

type Props = { day: number };

export function ChatScriptAdmin({ day }: Props) {
  const [script, setScript] = useState<ChatScript>({});
  const [meta, setMeta] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [draftEg, setDraftEg] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`/api/v2/admin/lessons/${day}/chat-script`);
      if (!res.ok) throw new Error(await res.text());
      const data = (await res.json()) as {
        chat_script: ChatScript;
        meta?: unknown;
      };
      setScript(data.chat_script ?? {});
      setMeta(data.meta ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [day]);

  useEffect(() => {
    void load();
  }, [load]);

  const entries = Object.entries(script).filter(
    (e): e is [string, ChatScriptLine] => Boolean(e[1]?.eg),
  );

  async function patch(body: unknown) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/v2/admin/lessons/${day}/chat-script`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = (await res.json()) as {
        chat_script?: ChatScript;
        jobId?: string;
      };
      if (data.chat_script) setScript(data.chat_script);
      if (data.jobId) setMessage(`Queued chat_script job ${data.jobId}`);
      else setMessage('Saved');
      setEditing(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-v2-row border border-v2-rule bg-v2-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-[family-name:var(--font-v2-display-ar)] text-xl text-v2-ink">
          Chat script
        </h2>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/day/${day}/chat`}
            className="rounded-md border border-v2-rule px-3 py-1.5 text-sm text-v2-primary"
          >
            Play as learner
          </Link>
          <button
            type="button"
            disabled={busy}
            onClick={() => void patch({ action: 'regenerate' })}
            className="rounded-md bg-v2-primary px-3 py-1.5 text-sm text-white disabled:opacity-40"
          >
            Regenerate job
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void load()}
            className="rounded-md border border-v2-rule px-3 py-1.5 text-sm"
          >
            Refresh
          </button>
        </div>
      </div>

      {error ? (
        <p className="text-sm text-amber-800">{error}</p>
      ) : null}
      {message ? (
        <p className="text-sm text-emerald-800">{message}</p>
      ) : null}
      {meta ? (
        <pre className="max-h-24 overflow-auto rounded bg-v2-paper p-2 text-[11px] text-v2-ink-muted">
          {JSON.stringify(meta, null, 2)}
        </pre>
      ) : null}

      {!entries.length ? (
        <p className="text-sm text-v2-ink-muted">
          No fillers yet — run the chat_script job or regenerate.
        </p>
      ) : (
        <ul className="space-y-2">
          {entries.map(([key, line]) => (
            <li
              key={key}
              className="rounded-lg border border-v2-rule bg-v2-paper p-3"
            >
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <code className="text-xs text-v2-ink-muted">{key}</code>
                <span className="rounded-full bg-v2-card px-2 py-0.5 text-[11px]">
                  {line.type}
                </span>
              </div>
              {editing === key ? (
                <div className="space-y-2">
                  <textarea
                    className="w-full rounded border border-v2-rule p-2 font-[family-name:var(--font-v2-arabic)] text-sm"
                    rows={2}
                    dir="rtl"
                    value={draftEg}
                    onChange={(e) => setDraftEg(e.target.value)}
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy || !draftEg.trim()}
                      className="rounded bg-v2-primary px-3 py-1 text-sm text-white disabled:opacity-40"
                      onClick={() =>
                        void patch({
                          action: 'upsert',
                          key,
                          line: { ...line, eg: draftEg.trim() },
                        })
                      }
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      className="rounded border border-v2-rule px-3 py-1 text-sm"
                      onClick={() => setEditing(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <p
                    dir="rtl"
                    className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink"
                  >
                    {line.eg}
                  </p>
                  {line.why ? (
                    <p
                      dir="rtl"
                      className="mt-1 font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted"
                    >
                      why: {line.why}
                    </p>
                  ) : null}
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      className="text-xs text-v2-primary underline"
                      onClick={() => {
                        setEditing(key);
                        setDraftEg(line.eg);
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="text-xs text-amber-800 underline"
                      disabled={busy}
                      onClick={() =>
                        void patch({ action: 'remove', key })
                      }
                    >
                      Remove
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
