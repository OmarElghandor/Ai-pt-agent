'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

type StartReady = {
  status: 'ready';
  window_key: string;
  window_days: number[];
  session_id: string;
  pack_version: string;
  scenes: Array<{ id: string; title_eg: string }>;
  current: {
    beat_id?: string;
    beat_kind?: string;
    scene_id?: string;
    scene_title?: string;
    narration_eg?: string;
    character_line?: string;
    speaker?: string;
    help_first_words?: string;
  };
  learner_name: string;
};

type Bubble = {
  id: string;
  role: 'nour' | 'character' | 'learner' | 'system';
  text: string;
  speaker?: string;
};

const BANNED_READY = /مش جاهز|لليوم\s*\d/u;

export function ConvoReviewSession({
  dayOverride,
}: {
  dayOverride?: number | null;
}) {
  const [phase, setPhase] = useState<
    'loading' | 'empty' | 'building' | 'flagged' | 'ready' | 'done' | 'error'
  >('loading');
  const [message, setMessage] = useState('بنجهّز المحادثة…');
  const [session, setSession] = useState<StartReady | null>(null);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [chips, setChips] = useState<Array<'continue' | 'done'> | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const windowKeyRef = useRef<string | null>(null);

  const pushOpening = useCallback((ready: StartReady) => {
    const next: Bubble[] = [];
    if (ready.current.scene_title) {
      next.push({
        id: `scene-${ready.current.scene_id}`,
        role: 'system',
        text: ready.current.scene_title,
      });
    }
    if (ready.current.narration_eg) {
      next.push({
        id: `nar-${ready.current.beat_id}`,
        role: 'nour',
        text: ready.current.narration_eg,
      });
    }
    if (ready.current.character_line) {
      next.push({
        id: `line-${ready.current.beat_id}`,
        role: 'character',
        text: ready.current.character_line,
        speaker: ready.current.speaker,
      });
    }
    setBubbles(next);
  }, []);

  const start = useCallback(async () => {
    setPhase('loading');
    setMessage('بنجهّز المحادثة…');
    const res = await fetch('/api/v2/convo-review/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        day: dayOverride ?? undefined,
      }),
    });
    if (!res.ok) {
      setPhase('error');
      setMessage('حصلت مشكلة — جرّب تاني');
      return;
    }
    const data = await res.json();
    if (data.status === 'empty') {
      setPhase('empty');
      setMessage('لسه مفيش محادثة — خلّص درس الأول');
      return;
    }
    if (data.status === 'building') {
      setPhase('building');
      setMessage(data.message || 'بنجهّز المحادثة…');
      windowKeyRef.current = data.window_key;
      return;
    }
    if (data.status === 'flagged') {
      setPhase('flagged');
      setMessage(data.message || 'المحادثة مش جاهزة النهارده');
      return;
    }
    if (data.status === 'ready') {
      // Never show "مش جاهز" when a window/pack exists
      if (BANNED_READY.test(String(data.message ?? ''))) {
        setPhase('error');
        setMessage('بنجهّز المحادثة…');
        return;
      }
      setSession(data as StartReady);
      setPhase('ready');
      pushOpening(data as StartReady);
    }
  }, [dayOverride, pushOpening]);

  useEffect(() => {
    void start();
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [start]);

  useEffect(() => {
    if (phase !== 'building' || !windowKeyRef.current) return;
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      const key = windowKeyRef.current;
      if (!key) return;
      const res = await fetch(
        `/api/v2/convo-review/pack-status?window_key=${encodeURIComponent(key)}`,
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data.status === 'ready') {
        if (pollRef.current) clearInterval(pollRef.current);
        void start();
      } else if (data.status === 'flagged') {
        if (pollRef.current) clearInterval(pollRef.current);
        setPhase('flagged');
        setMessage(data.message || 'المحادثة مش جاهزة النهارده');
      } else {
        setMessage(data.message || 'بنجهّز المحادثة…');
      }
    }, 1200);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [phase, start]);

  async function submit(extra?: {
    quit?: boolean;
    continue_scene?: boolean;
    text?: string;
  }) {
    if (!session || busy) return;
    setBusy(true);
    setChips(null);
    const learnerText = extra?.text ?? text;
    if (learnerText && !extra?.quit && !extra?.continue_scene) {
      setBubbles((b) => [
        ...b,
        {
          id: `me-${Date.now()}`,
          role: 'learner',
          text: learnerText,
        },
      ]);
    }
    try {
      const res = await fetch('/api/v2/convo-review/turn', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          session_id: session.session_id,
          text: learnerText,
          input_mode: 'typed',
          quit: extra?.quit,
          continue_scene: extra?.continue_scene,
        }),
      });
      const data = await res.json();
      setText('');
      const add: Bubble[] = [];
      if (data.shown?.ack_eg) {
        add.push({
          id: `ack-${Date.now()}`,
          role: 'nour',
          text: data.shown.ack_eg,
        });
      }
      if (data.shown?.fix_line) {
        add.push({
          id: `fix-${Date.now()}`,
          role: 'nour',
          text: `قولها تاني: ${data.shown.fix_line}`,
        });
      }
      if (data.shown?.hint_eg && !data.shown?.fix_line) {
        add.push({
          id: `hint-${Date.now()}`,
          role: 'nour',
          text: data.shown.hint_eg,
        });
      }
      if (data.shown?.given_answer) {
        add.push({
          id: `gave-${Date.now()}`,
          role: 'nour',
          text: data.shown.given_answer,
        });
      }
      if (data.shown?.next_line) {
        add.push({
          id: `next-${Date.now()}`,
          role: 'character',
          text: data.shown.next_line,
        });
      }
      if (data.shown?.narration_eg) {
        add.push({
          id: `nar2-${Date.now()}`,
          role: 'nour',
          text: data.shown.narration_eg,
        });
      }
      if (data.shown?.character_line) {
        add.push({
          id: `char2-${Date.now()}`,
          role: 'character',
          text: data.shown.character_line,
        });
      }
      if (add.length) setBubbles((b) => [...b, ...add]);
      if (data.shown?.chips) setChips(data.shown.chips);
      if (data.done || data.verdict === 'quit') {
        setPhase('done');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-[390px] flex-1 flex-col px-4 py-4">
      <header className="mb-3 flex items-center justify-between gap-2">
        <Link
          href="/talk"
          className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-primary"
        >
          رجوع
        </Link>
        <h1 className="font-[family-name:var(--font-v2-arabic)] text-base font-semibold text-v2-ink">
          راجع بالكلام
        </h1>
        <span className="w-10" />
      </header>

      {session?.current.scene_title ? (
        <p className="mb-2 text-center font-[family-name:var(--font-v2-arabic)] text-xs text-v2-muted">
          {session.current.scene_title}
        </p>
      ) : null}

      {phase === 'loading' || phase === 'building' ? (
        <p className="mt-8 text-center font-[family-name:var(--font-v2-arabic)] text-v2-ink">
          {message || 'بنجهّز المحادثة…'}
        </p>
      ) : null}

      {phase === 'empty' ? (
        <p className="mt-8 text-center font-[family-name:var(--font-v2-arabic)] text-v2-ink">
          {message}
        </p>
      ) : null}

      {phase === 'flagged' ? (
        <div className="mt-8 flex flex-col items-center gap-4">
          <p className="text-center font-[family-name:var(--font-v2-arabic)] text-v2-ink">
            المحادثة مش جاهزة النهارده
          </p>
          <Link
            href="/review"
            className="rounded-xl bg-v2-primary px-4 py-2 font-[family-name:var(--font-v2-arabic)] text-sm text-white"
          >
            روح للمراجعة
          </Link>
        </div>
      ) : null}

      {phase === 'ready' || phase === 'done' ? (
        <>
          <div className="flex flex-1 flex-col gap-2 overflow-y-auto pb-4">
            {bubbles.map((b) => (
              <div
                key={b.id}
                className={
                  b.role === 'learner'
                    ? 'self-end rounded-2xl bg-v2-primary/15 px-3 py-2 text-sm text-v2-ink'
                    : b.role === 'system'
                      ? 'self-center font-[family-name:var(--font-v2-arabic)] text-xs text-v2-muted'
                      : 'self-start rounded-2xl bg-v2-surface px-3 py-2 text-sm text-v2-ink'
                }
              >
                {b.role === 'character' && b.speaker ? (
                  <div className="mb-0.5 text-[10px] uppercase text-v2-muted">
                    {b.speaker}
                  </div>
                ) : null}
                <div
                  className={
                    b.role === 'nour' || b.role === 'system'
                      ? 'font-[family-name:var(--font-v2-arabic)]'
                      : undefined
                  }
                >
                  {b.text}
                </div>
              </div>
            ))}
          </div>

          {phase === 'done' ? (
            <p className="py-4 text-center font-[family-name:var(--font-v2-arabic)] text-v2-ink">
              خلصت المحادثة ✓
            </p>
          ) : (
            <div className="sticky bottom-0 border-t border-v2-border bg-v2-bg py-3">
              {chips ? (
                <div className="mb-2 flex gap-2">
                  {chips.includes('continue') ? (
                    <button
                      type="button"
                      className="rounded-xl bg-v2-primary px-3 py-2 font-[family-name:var(--font-v2-arabic)] text-sm text-white"
                      onClick={() => void submit({ continue_scene: true })}
                    >
                      نكمل المشهد
                    </button>
                  ) : null}
                  {chips.includes('done') ? (
                    <button
                      type="button"
                      className="rounded-xl border border-v2-border px-3 py-2 font-[family-name:var(--font-v2-arabic)] text-sm"
                      onClick={() => void submit({ quit: true })}
                    >
                      خلّصنا
                    </button>
                  ) : null}
                </div>
              ) : null}
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit();
                }}
              >
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="اكتب ردك…"
                  className="flex-1 rounded-xl border border-v2-border bg-v2-surface px-3 py-2 text-sm"
                  disabled={busy}
                />
                <button
                  type="submit"
                  disabled={busy || !text.trim()}
                  className="rounded-xl bg-v2-primary px-4 py-2 text-sm text-white disabled:opacity-40"
                >
                  إرسال
                </button>
              </form>
            </div>
          )}
        </>
      ) : null}
    </main>
  );
}
