'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createIncrementalPtParser,
  extractPtOnly,
  parsePtReply,
  type ChatLine,
} from '@/lib/v2/chat/parsePtSpans';
import type { ChatMessage, ChatTurnMetrics } from '@/lib/v2/chat/types';
import { ChatBubble } from './ChatBubble';
import {
  ChatCorrectionCard,
  type ChatCorrectionData,
} from './ChatCorrectionCard';
import { ChatVoiceBar } from './ChatVoiceBar';

const STARTERS = [
  'علّميني الاتجاهات',
  'يلا ندردش عن يومي',
  'إزاي أطلب في كافيه؟',
  'Olá, tudo bem?',
];

type UiMessage =
  | {
      id: string;
      kind: 'user';
      text: string;
      correction?: ChatCorrectionData | null;
    }
  | {
      id: string;
      kind: 'assistant';
      lines: ChatLine[];
      streaming?: boolean;
      autoPlay?: boolean;
    };

type HintState = {
  tl: string;
  ar: string;
} | null;

function parseSseChunk(
  buffer: string,
): { events: unknown[]; rest: string } {
  const events: unknown[] = [];
  const parts = buffer.split('\n\n');
  const rest = parts.pop() ?? '';
  for (const part of parts) {
    for (const line of part.split('\n')) {
      if (line.startsWith('data: ')) {
        try {
          events.push(JSON.parse(line.slice(6)));
        } catch {
          /* ignore */
        }
      }
    }
  }
  return { events, rest };
}

export function ChatSession() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<ChatTurnMetrics | null>(null);
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [hint, setHint] = useState<HintState>(null);
  const [hintBusy, setHintBusy] = useState(false);
  const [fillText, setFillText] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const starting = useRef(false);

  const scrollDown = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const loadSession = useCallback(async (fresh = false) => {
    setBootError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/v2/chat/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fresh ? { fresh: true } : {}),
      });
      const data = (await res.json()) as {
        session_id?: string;
        messages?: ChatMessage[];
        error?: string;
      };
      if (!res.ok || !data.session_id) {
        setBootError(data.error || 'مقدرناش نفتح المحادثة');
        return;
      }
      setSessionId(data.session_id);
      const ui: UiMessage[] = (data.messages ?? []).map((m, i) =>
        m.role === 'user'
          ? { id: `h-u-${i}`, kind: 'user', text: m.text }
          : {
              id: `h-a-${i}`,
              kind: 'assistant',
              lines: parsePtReply(m.text),
              autoPlay: false,
            },
      );
      setMessages(ui);
      setHint(null);
      setMetrics(null);
    } catch {
      setBootError('مقدرناش نفتح المحادثة');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (starting.current) return;
    starting.current = true;
    void loadSession(false);
  }, [loadSession]);

  useEffect(() => {
    scrollDown();
  }, [messages, scrollDown]);

  async function send(text: string) {
    if (!sessionId || busy || !text.trim()) return;
    const userText = text.trim();
    const userId = `u-${Date.now()}`;
    const asstId = `a-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: userId, kind: 'user', text: userText },
      {
        id: asstId,
        kind: 'assistant',
        lines: [],
        streaming: true,
        autoPlay: true,
      },
    ]);
    setBusy(true);
    setHint(null);

    const splitter = createIncrementalPtParser();
    let raw = '';

    // Correction runs in parallel and never delays the reply.
    const lastAsst = [...messages]
      .reverse()
      .find((m) => m.kind === 'assistant');
    const character_tl =
      lastAsst && lastAsst.kind === 'assistant'
        ? lastAsst.lines
            .flatMap((l) => l.spans.filter((s) => s.kind === 'pt').map((s) => s.text))
            .join(' ')
            .trim() || extractPtOnly(lastAsst.lines.map((l) => l.text).join('\n'))
        : undefined;
    void fetch('/api/v2/chat/correct', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session_id: sessionId,
        text: userText,
        character_tl,
      }),
    })
      .then(async (r) => {
        if (!r.ok) return;
        const data = (await r.json()) as {
          correction?: ChatCorrectionData | null;
        };
        if (!data.correction) return;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === userId && m.kind === 'user'
              ? { ...m, correction: data.correction }
              : m,
          ),
        );
      })
      .catch(() => undefined);

    try {
      const res = await fetch('/api/v2/chat/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, text: userText }),
      });
      if (res.status === 429) {
        setMessages((prev) =>
          prev.filter((m) => m.id !== asstId && m.id !== userId),
        );
        setBootError('وصلت للحد اليومي للمحادثة. بكرة نكمل.');
        return;
      }
      if (!res.ok || !res.body) {
        throw new Error('turn failed');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const { events, rest } = parseSseChunk(buf);
        buf = rest;
        for (const ev of events) {
          const e = ev as {
            type?: string;
            text?: string;
            reply?: string;
            metrics?: ChatTurnMetrics;
            message?: string;
          };
          if (e.type === 'delta' && e.text) {
            raw += e.text;
            const finished = splitter.push(e.text);
            if (finished.length) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === asstId && m.kind === 'assistant'
                    ? {
                        ...m,
                        lines: [...m.lines, ...finished],
                        streaming: true,
                        autoPlay: true,
                      }
                    : m,
                ),
              );
            }
          } else if (e.type === 'done') {
            const tail = splitter.flush();
            const finalLines =
              e.reply != null ? parsePtReply(e.reply) : undefined;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === asstId && m.kind === 'assistant'
                  ? {
                      ...m,
                      lines: finalLines ?? [...m.lines, ...tail],
                      streaming: false,
                      autoPlay: true,
                    }
                  : m,
              ),
            );
            if (e.metrics) setMetrics(e.metrics);
          } else if (e.type === 'error') {
            throw new Error(e.message || 'turn error');
          }
        }
      }
      void raw;
    } catch {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === asstId && m.kind === 'assistant'
            ? {
                ...m,
                lines:
                  m.lines.length > 0
                    ? m.lines
                    : [
                        {
                          kind: 'eg' as const,
                          spans: [{ kind: 'eg' as const, text: '…' }],
                          text: '…',
                        },
                      ],
                streaming: false,
              }
            : m,
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  async function onTapTranslate(tl: string) {
    if (translations[tl]) return;
    try {
      const res = await fetch('/api/v2/chat/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: tl }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { ar?: string };
      if (data.ar) {
        setTranslations((prev) => ({ ...prev, [tl]: data.ar! }));
      }
    } catch {
      /* C4 may not be live yet */
    }
  }

  async function onHint() {
    if (!sessionId || hintBusy) return;
    setHintBusy(true);
    try {
      const res = await fetch('/api/v2/chat/hint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { tl?: string; ar?: string };
      if (data.tl) setHint({ tl: data.tl, ar: data.ar ?? '' });
    } catch {
      /* C6 */
    } finally {
      setHintBusy(false);
    }
  }

  async function newChat() {
    setMenuOpen(false);
    await loadSession(true);
  }

  const empty = messages.length === 0 && !busy;

  return (
    <div className="mx-auto flex h-[100dvh] max-w-[390px] flex-col bg-[var(--ft-canvas,#f7faf8)]">
      <header className="relative flex items-center gap-2 border-b border-[var(--ft-border)] bg-white px-3 py-2">
        <Link
          href="/talk"
          className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--ft-ink)]"
          aria-label="رجوع"
        >
          <span className="material-symbols-rounded">arrow_forward</span>
        </Link>
        <div className="min-w-0 flex-1">
          <p className="font-[family-name:var(--font-ft-pt)] text-[16px] font-semibold text-[var(--ft-ink)]">
            Nour
          </p>
          <p
            dir="rtl"
            className="font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]"
          >
            صاحبتك في لشبونة
          </p>
        </div>
        <button
          type="button"
          className="flex h-10 w-10 items-center justify-center rounded-full"
          aria-label="القائمة"
          onClick={() => setMenuOpen((v) => !v)}
        >
          <span className="material-symbols-rounded">more_horiz</span>
        </button>
        {menuOpen ? (
          <div className="absolute end-2 top-12 z-20 min-w-[10rem] rounded-2xl bg-white p-1 shadow-[var(--ft-shadow-soft)] ring-1 ring-[var(--ft-border)]">
            <button
              type="button"
              onClick={() => void newChat()}
              className="block w-full rounded-xl px-3 py-2 text-start font-[family-name:var(--font-ft-ar)] text-[14px] hover:bg-[var(--ft-mist)]"
            >
              محادثة جديدة
            </button>
          </div>
        ) : null}
      </header>

      {bootError ? (
        <p
          dir="rtl"
          className="mx-3 mt-2 rounded-xl bg-[var(--ft-coach)] px-3 py-2 font-[family-name:var(--font-ft-ar)] text-[13px]"
        >
          {bootError}
        </p>
      ) : null}

      {metrics && process.env.NODE_ENV !== 'production' ? (
        <p className="px-3 pt-1 font-mono text-[10px] text-[var(--ft-text-secondary)]">
          ttft {metrics.ttft_ms}ms · in {metrics.input_tokens} · out{' '}
          {metrics.output_tokens} · {metrics.model}
        </p>
      ) : null}

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-3 py-3">
        {empty ? (
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {STARTERS.map((s) => (
              <button
                key={s}
                type="button"
                disabled={!sessionId || busy}
                onClick={() => void send(s)}
                className="rounded-full border border-[var(--ft-border)] bg-white px-3 py-2 font-[family-name:var(--font-ft-ar)] text-[13px] shadow-sm"
              >
                {s}
              </button>
            ))}
          </div>
        ) : null}

        {messages.map((m) =>
          m.kind === 'user' ? (
            <div key={m.id} className="flex flex-col items-end gap-0 self-end">
              <div className="max-w-[85%] rounded-[20px] rounded-se-md bg-[var(--ft-sage)] px-3.5 py-2.5 text-[var(--ft-on-sage,#fff)]">
                <p dir="auto" className="text-[15px] leading-snug">
                  {m.text}
                </p>
              </div>
              {m.correction ? (
                <ChatCorrectionCard data={m.correction} day={1} />
              ) : null}
            </div>
          ) : (
            <ChatBubble
              key={m.id}
              lines={m.lines}
              streaming={m.streaming}
              autoPlay={m.autoPlay}
              onTapTranslate={onTapTranslate}
              translations={translations}
            />
          ),
        )}
        <div ref={bottomRef} />
      </div>

      {hint ? (
        <div className="mx-3 mb-1 flex items-start gap-2 rounded-2xl border border-[var(--ft-border)] bg-white px-3 py-2 shadow-sm">
          <button
            type="button"
            className="min-w-0 flex-1 text-start"
            onClick={() => {
              setFillText(hint.tl);
              setHint(null);
            }}
          >
            <p
              dir="ltr"
              lang="pt"
              className="font-[family-name:var(--font-ft-pt)] text-[14px] font-semibold"
            >
              {hint.tl}
            </p>
            {hint.ar ? (
              <p
                dir="rtl"
                className="mt-1 font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]"
              >
                {hint.ar}
              </p>
            ) : null}
          </button>
          <button
            type="button"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--ft-sage)] text-white"
            aria-label="سمع التلميح"
            onClick={() => {
              void import('./fetchChatTts').then(({ playChatTts }) =>
                playChatTts(hint.tl, 'tl'),
              );
            }}
          >
            <span className="material-symbols-rounded text-[18px]">
              volume_up
            </span>
          </button>
        </div>
      ) : null}

      <ChatVoiceBar
        busy={busy || !sessionId}
        onSend={(t) => void send(t)}
        onHint={() => void onHint()}
        hintBusy={hintBusy}
        fillText={fillText}
        onFillConsumed={() => setFillText(null)}
      />
    </div>
  );
}
