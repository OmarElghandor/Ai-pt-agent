'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChatVoiceBar } from '@/components/v2/chat/ChatVoiceBar';
import { CharacterBubble } from '@/components/v2/convo/CharacterBubble';
import { LearnerBubble } from '@/components/v2/convo/LearnerBubble';
import { CorrectFixedPanel } from '@/components/v2/speech/CorrectFixedPanel';
import { ConvoEndCard } from './ConvoEndCard';
import { ConvoNourNote } from './ConvoNourNote';
import { ConvoScenePill } from './ConvoScenePill';
import { castDisplayName, castVoice } from './castUi';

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
    character_ar?: string;
    speaker?: string;
    help_first_words?: string;
  };
  learner_name: string;
};

type Bubble =
  | {
      id: string;
      kind: 'scene';
      title: string;
    }
  | {
      id: string;
      kind: 'nour';
      lines: string[];
      revealed: number;
    }
  | {
      id: string;
      kind: 'character';
      speaker?: string;
      tl: string;
      ar?: string;
    }
  | {
      id: string;
      kind: 'learner';
      text: string;
      mark?: 'correct' | 'fixed' | 'wrong';
    }
  | {
      id: string;
      kind: 'hint';
      text: string;
    }
  | {
      id: string;
      kind: 'correct_fixed';
      learnerText: string;
      correctedTl: string;
      feedbackEg?: string;
    };

const BANNED_READY = /مش جاهز|لليوم\s*\d/u;

function splitEgLines(text: string): string[] {
  const parts = text
    .split(/(?<=[.!?؟…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length ? parts : [text.trim()].filter(Boolean);
}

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
  const [sceneTitle, setSceneTitle] = useState<string | null>(null);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [helpWords, setHelpWords] = useState<string | null>(null);
  const [fillHint, setFillHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [chips, setChips] = useState<Array<'continue' | 'done'> | null>(null);
  const [people, setPeople] = useState<Set<string>>(() => new Set());
  const [firstTryCorrect, setFirstTryCorrect] = useState(0);
  const [revisit, setRevisit] = useState<string[]>([]);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const windowKeyRef = useRef<string | null>(null);
  const attemptByBeat = useRef<Record<string, number>>({});
  const threadRef = useRef<HTMLDivElement | null>(null);

  const pushOpening = useCallback((ready: StartReady) => {
    const next: Bubble[] = [];
    if (ready.current.scene_title) {
      setSceneTitle(ready.current.scene_title);
    }
    if (ready.current.narration_eg) {
      next.push({
        id: `nar-${ready.current.beat_id}`,
        kind: 'nour',
        lines: splitEgLines(ready.current.narration_eg),
        revealed: 1,
      });
    }
    if (ready.current.character_line) {
      next.push({
        id: `line-${ready.current.beat_id}`,
        kind: 'character',
        speaker: ready.current.speaker,
        tl: ready.current.character_line,
        ar: ready.current.character_ar,
      });
      if (ready.current.speaker) {
        setPeople((prev) => new Set(prev).add(ready.current.speaker!));
      }
    }
    setHelpWords(ready.current.help_first_words ?? null);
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

  // Reveal Nour lines one by one
  useEffect(() => {
    const nour = [...bubbles]
      .reverse()
      .find((b) => b.kind === 'nour' && b.revealed < b.lines.length);
    if (!nour || nour.kind !== 'nour') return;
    const t = window.setTimeout(() => {
      setBubbles((prev) =>
        prev.map((b) =>
          b.id === nour.id && b.kind === 'nour'
            ? { ...b, revealed: Math.min(b.lines.length, b.revealed + 1) }
            : b,
        ),
      );
    }, 700);
    return () => window.clearTimeout(t);
  }, [bubbles]);

  useEffect(() => {
    threadRef.current?.scrollTo({
      top: threadRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [bubbles, chips, phase]);

  async function submit(extra?: {
    quit?: boolean;
    continue_scene?: boolean;
    text?: string;
    input_mode?: 'spoken' | 'typed';
  }) {
    if (!session || busy) return;
    setBusy(true);
    setChips(null);
    const learnerText = (extra?.text ?? '').trim();
    const beatId = session.current.beat_id;
    if (learnerText && !extra?.quit && !extra?.continue_scene) {
      setBubbles((b) => [
        ...b,
        {
          id: `me-${Date.now()}`,
          kind: 'learner',
          text: learnerText,
        },
      ]);
      if (beatId) {
        attemptByBeat.current[beatId] =
          (attemptByBeat.current[beatId] ?? 0) + 1;
      }
    }
    try {
      const res = await fetch('/api/v2/convo-review/turn', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          session_id: session.session_id,
          text: learnerText,
          input_mode: extra?.input_mode ?? 'typed',
          quit: extra?.quit,
          continue_scene: extra?.continue_scene,
        }),
      });
      const data = await res.json();
      const add: Bubble[] = [];
      const verdict = String(data.verdict ?? '');

      if (verdict === 'correct' || verdict === 'correct_form') {
        const attempts = beatId ? attemptByBeat.current[beatId] ?? 1 : 1;
        if (attempts === 1) setFirstTryCorrect((n) => n + 1);
        setBubbles((prev) =>
          prev.map((b) =>
            b.kind === 'learner' && b.id.startsWith('me-')
              ? { ...b, mark: 'correct' as const }
              : b,
          ),
        );
      }

      if (data.shown?.ack_eg) {
        add.push({
          id: `ack-${Date.now()}`,
          kind: 'nour',
          lines: splitEgLines(data.shown.ack_eg),
          revealed: 1,
        });
      }

      if (verdict === 'correct_fixed' && data.shown?.fix_line) {
        setBubbles((prev) => {
          const marked = prev.map((b) =>
            b.kind === 'learner' && b.id.startsWith('me-')
              ? { ...b, mark: 'fixed' as const }
              : b,
          );
          return [
            ...marked,
            {
              id: `fix-${Date.now()}`,
              kind: 'correct_fixed' as const,
              learnerText,
              correctedTl: String(data.shown.fix_line),
              feedbackEg: data.shown?.ack_eg
                ? undefined
                : data.shown?.hint_eg,
            },
          ];
        });
      } else if (data.shown?.fix_line) {
        add.push({
          id: `fix-${Date.now()}`,
          kind: 'correct_fixed',
          learnerText,
          correctedTl: String(data.shown.fix_line),
          feedbackEg: data.shown?.hint_eg,
        });
      }

      if (
        data.shown?.hint_eg &&
        !data.shown?.fix_line &&
        verdict !== 'correct'
      ) {
        add.push({
          id: `hint-${Date.now()}`,
          kind: 'hint',
          text: data.shown.hint_eg,
        });
        setBubbles((prev) =>
          prev.map((b) =>
            b.kind === 'learner' && b.id.startsWith('me-')
              ? { ...b, mark: 'wrong' as const }
              : b,
          ),
        );
      }
      if (data.shown?.given_answer) {
        add.push({
          id: `gave-${Date.now()}`,
          kind: 'hint',
          text: `الأحسن: ${data.shown.given_answer}`,
        });
        if (data.shown.given_answer) {
          setRevisit((r) =>
            r.includes(data.shown.given_answer)
              ? r
              : [...r, String(data.shown.given_answer)],
          );
        }
      }

      const nextSceneTitle = data.shown?.scene_title as string | undefined;
      const nextSceneId = data.shown?.scene_id as string | undefined;
      if (
        nextSceneTitle &&
        nextSceneTitle !== sceneTitle &&
        (nextSceneId || nextSceneTitle)
      ) {
        add.push({
          id: `scene-${Date.now()}`,
          kind: 'scene',
          title: nextSceneTitle,
        });
        setSceneTitle(nextSceneTitle);
      }

      if (data.shown?.narration_eg) {
        add.push({
          id: `nar2-${Date.now()}`,
          kind: 'nour',
          lines: splitEgLines(data.shown.narration_eg),
          revealed: 1,
        });
      }
      if (data.shown?.next_line) {
        add.push({
          id: `next-${Date.now()}`,
          kind: 'character',
          speaker: data.shown?.speaker ?? session.current.speaker,
          tl: data.shown.next_line,
          ar: data.shown?.next_line_ar,
        });
      }
      if (data.shown?.character_line) {
        add.push({
          id: `char2-${Date.now()}`,
          kind: 'character',
          speaker: data.shown?.speaker ?? session.current.speaker,
          tl: data.shown.character_line,
          ar: data.shown?.character_ar,
        });
        const sp = data.shown?.speaker ?? session.current.speaker;
        if (sp) setPeople((prev) => new Set(prev).add(sp));
      }

      if (add.length) setBubbles((b) => [...b, ...add]);
      if (data.shown?.chips) setChips(data.shown.chips);
      if (data.shown?.help_first_words != null) {
        setHelpWords(data.shown.help_first_words || null);
      }
      if (data.current) {
        setSession((s) =>
          s
            ? {
                ...s,
                current: { ...s.current, ...data.current },
              }
            : s,
        );
        if (data.current.scene_title) setSceneTitle(data.current.scene_title);
        if (data.current.help_first_words != null) {
          setHelpWords(data.current.help_first_words || null);
        }
      }
      if (data.done || data.verdict === 'quit') {
        setPhase('done');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="v2-free-talk mx-auto flex h-[100dvh] w-full max-w-[390px] flex-col overflow-hidden bg-[var(--ft-canvas,#f7faf8)]">
      <header className="relative flex items-center gap-2 border-b border-[var(--ft-border)] bg-white px-3 py-2">
        <Link
          href="/talk"
          aria-label="رجوع"
          className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--ft-ink)]"
        >
          <span className="material-symbols-rounded">arrow_forward</span>
        </Link>
        <div className="min-w-0 flex-1">
          <p className="font-[family-name:var(--font-ft-pt)] text-[16px] font-semibold text-[var(--ft-ink)]">
            راجع بالكلام
          </p>
          {sceneTitle ? (
            <div className="mt-0.5">
              <ConvoScenePill label={sceneTitle} />
            </div>
          ) : null}
        </div>
      </header>

      {phase === 'loading' || phase === 'building' ? (
        <p className="mt-8 px-3 text-center font-[family-name:var(--font-ft-ar)] text-[var(--ft-ink)]">
          {message || 'بنجهّز المحادثة…'}
        </p>
      ) : null}

      {phase === 'empty' ? (
        <p className="mt-8 px-3 text-center font-[family-name:var(--font-ft-ar)] text-[var(--ft-ink)]">
          {message}
        </p>
      ) : null}

      {phase === 'flagged' || phase === 'error' ? (
        <div className="mt-8 flex flex-col items-center gap-4 px-3">
          <p className="text-center font-[family-name:var(--font-ft-ar)] text-[var(--ft-ink)]">
            {phase === 'flagged' ? 'المحادثة مش جاهزة النهارده' : message}
          </p>
          <Link
            href="/review"
            className="rounded-full border border-[var(--ft-border)] bg-white px-4 py-2 font-[family-name:var(--font-ft-ar)] text-sm shadow-sm"
          >
            روح للمراجعة
          </Link>
        </div>
      ) : null}

      {phase === 'ready' || phase === 'done' ? (
        <>
          <div
            ref={threadRef}
            className="flex flex-1 flex-col gap-3 overflow-y-auto px-3 py-3"
          >
            {bubbles.map((b) => {
              if (b.kind === 'scene') {
                return (
                  <div key={b.id} className="flex justify-center py-1">
                    <ConvoScenePill label={b.title} />
                  </div>
                );
              }
              if (b.kind === 'nour') {
                const text = b.lines.slice(0, b.revealed).join(' ');
                return <ConvoNourNote key={b.id} text={text} />;
              }
              if (b.kind === 'character') {
                return (
                  <CharacterBubble
                    key={b.id}
                    tl={b.tl}
                    meaningEg={b.ar}
                    partnerName={castDisplayName(b.speaker)}
                    voice={castVoice(b.speaker)}
                    autoPlay
                  />
                );
              }
              if (b.kind === 'learner') {
                return (
                  <div key={b.id} className="flex flex-col items-end gap-1 self-end">
                    <LearnerBubble tl={b.text} />
                    {b.mark === 'correct' ? (
                      <span className="px-1 font-[family-name:var(--font-ft-ar)] text-xs font-semibold text-[var(--ft-sage)]">
                        ✓
                      </span>
                    ) : null}
                    {b.mark === 'fixed' ? (
                      <span className="px-1 font-[family-name:var(--font-ft-ar)] text-xs text-[var(--ft-correction-text)]">
                        قربت
                      </span>
                    ) : null}
                  </div>
                );
              }
              if (b.kind === 'correct_fixed') {
                return (
                  <CorrectFixedPanel
                    key={b.id}
                    learnerText={b.learnerText}
                    correctedTl={b.correctedTl}
                    feedbackEg={b.feedbackEg}
                  />
                );
              }
              if (b.kind === 'hint') {
                return (
                  <div
                    key={b.id}
                    className="mx-0 rounded-2xl border border-[var(--ft-border)] bg-white px-3 py-2 shadow-sm"
                  >
                    <p className="font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-correction-text)]">
                      {b.text}
                    </p>
                  </div>
                );
              }
              return null;
            })}

            {phase === 'done' ? (
              <ConvoEndCard
                peopleCount={Math.max(1, people.size)}
                firstTryCorrect={firstTryCorrect}
                revisitLabels={revisit}
              />
            ) : null}
          </div>

          {phase === 'ready' ? (
            <div className="shrink-0 border-t border-[var(--ft-border)] bg-white px-3 pb-safe pt-2 shadow-[var(--ft-shadow-dock)]">
              {chips ? (
                <div className="mb-2 flex flex-wrap gap-2 px-1">
                  {chips.includes('continue') ? (
                    <button
                      type="button"
                      className="rounded-full border border-[var(--ft-sage)]/40 bg-white px-3 py-1.5 font-[family-name:var(--font-ft-ar)] text-[13px] shadow-sm"
                      onClick={() => void submit({ continue_scene: true })}
                    >
                      نكمل المشهد
                    </button>
                  ) : null}
                  {chips.includes('done') ? (
                    <button
                      type="button"
                      className="rounded-full border border-[var(--ft-border)] bg-white px-3 py-1.5 font-[family-name:var(--font-ft-ar)] text-[13px] shadow-sm"
                      onClick={() => void submit({ quit: true })}
                    >
                      خلّصنا
                    </button>
                  ) : null}
                </div>
              ) : null}
              <ChatVoiceBar
                busy={busy}
                layout="chat"
                sttLanguage="pt-PT"
                onSend={(text) =>
                  void submit({ text, input_mode: 'spoken' })
                }
                onHint={
                  helpWords
                    ? () => setFillHint(helpWords)
                    : undefined
                }
                hintLabel="ساعدني أرد"
                fillText={fillHint}
                onFillConsumed={() => setFillHint(null)}
              />
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
