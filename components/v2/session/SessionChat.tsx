'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { TRANSLATIONS } from '@a-z-talkie/shared';
import type { ChatCorrectionData } from '@/components/v2/chat/ChatCorrectionCard';
import { Icon } from '@/components/v2/Icon';
import { SessionComposer } from './SessionComposer';
import { SessionMessages, type SessionUiMessage } from './SessionMessages';

const TALK = TRANSLATIONS['ar-EG'].talk;
const STORAGE_KEY = 'v2.nour.session.id';

type SessionCorrection = {
  severity?: string;
  corrected_tl?: string;
  original?: string;
  note_eg?: string;
  ar?: string;
};

type SessionStateMessage = {
  role: 'user' | 'assistant';
  text: string;
  correction?: SessionCorrection | null;
};

type BootSession = {
  id: string;
  status: string;
  messages: SessionStateMessage[];
};

let bootInFlight: Promise<BootSession> | null = null;

async function loadOrStartSession(): Promise<BootSession> {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    stored = null;
  }
  if (stored) {
    const existing = await readState(stored);
    if (existing?.status === 'active') return existing;
  }
  const res = await fetch('/api/v2/session/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic: 'seasons' }),
  });
  if (!res.ok) throw new Error('start failed');
  const data = (await res.json()) as {
    session_id?: string;
    status?: string;
    messages?: SessionStateMessage[];
  };
  if (!data.session_id) throw new Error('start failed');
  return {
    id: data.session_id,
    status: data.status ?? 'active',
    messages: data.messages ?? [],
  };
}

function toCard(correction: SessionCorrection | null | undefined): ChatCorrectionData | null {
  if (!correction?.corrected_tl || !correction.original) return null;
  return {
    severity: correction.severity === 'accent' ? 'accent' : 'error',
    corrected_tl: correction.corrected_tl,
    changes: [],
    note_eg: correction.note_eg ?? '',
    ar: correction.ar ?? '',
    original: correction.original,
  };
}

function fromState(messages: SessionStateMessage[]): SessionUiMessage[] {
  return messages.map((message, index) => ({
    id: `${message.role}-${index}-${message.text.slice(0, 12)}`,
    role: message.role,
    text: message.text,
    correction: toCard(message.correction),
  }));
}

function parseSseChunk(buffer: string): { events: unknown[]; rest: string } {
  const events: unknown[] = [];
  const parts = buffer.split('\n\n');
  const rest = parts.pop() ?? '';
  for (const part of parts) {
    for (const line of part.split('\n')) {
      if (!line.startsWith('data: ')) continue;
      try {
        events.push(JSON.parse(line.slice(6)));
      } catch {
        /* ignore */
      }
    }
  }
  return { events, rest };
}

async function readState(sessionId: string): Promise<{
  id: string;
  status: string;
  messages: SessionStateMessage[];
} | null> {
  const res = await fetch(
    `/api/v2/session/state?session_id=${encodeURIComponent(sessionId)}`,
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    session?: {
      id?: string;
      status?: string;
      messages?: SessionStateMessage[];
    };
  };
  if (!data.session?.id) return null;
  return {
    id: data.session.id,
    status: data.session.status ?? 'active',
    messages: data.session.messages ?? [],
  };
}

export function SessionChat() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [status, setStatus] = useState<'active' | 'closed'>('active');
  const [messages, setMessages] = useState<SessionUiMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const applySession = useCallback(
    (session: { id: string; status: string; messages: SessionStateMessage[] }) => {
      setSessionId(session.id);
      setStatus(session.status === 'closed' ? 'closed' : 'active');
      setMessages(fromState(session.messages));
      try {
        localStorage.setItem(STORAGE_KEY, session.id);
      } catch {
        /* ignore */
      }
    },
    [],
  );

  useEffect(() => {
    let alive = true;
    setBusy(true);
    setError(null);
    const pending = bootInFlight ?? loadOrStartSession();
    bootInFlight = pending;
    void pending
      .then((session) => {
        if (alive) applySession(session);
      })
      .catch(() => {
        if (alive) setError(TALK.sessionError);
      })
      .finally(() => {
        if (bootInFlight === pending) bootInFlight = null;
        if (alive) setBusy(false);
      });
    return () => {
      alive = false;
    };
  }, [applySession]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, busy]);

  async function send() {
    const text = draft.trim();
    if (!sessionId || !text || busy || status !== 'active') return;
    const userId = `user-${Date.now()}`;
    const assistantId = `assistant-${Date.now()}`;
    setDraft('');
    setBusy(true);
    setError(null);
    setMessages((prev) => [
      ...prev,
      { id: userId, role: 'user', text },
      { id: assistantId, role: 'assistant', text: '', streaming: true },
    ]);

    try {
      const res = await fetch('/api/v2/session/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, text }),
      });
      if (!res.ok || !res.body) throw new Error('turn failed');
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let raw = '';
      let correction: ChatCorrectionData | null = null;
      let closed = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const { events, rest } = parseSseChunk(buf);
        buf = rest;
        for (const event of events) {
          const row = event as {
            type?: string;
            text?: string;
            reply?: string;
            status?: string;
            correction?: SessionCorrection | null;
            message?: string;
          };
          if (row.type === 'delta' && row.text) {
            raw += row.text;
            const snapshot = raw;
            setMessages((prev) =>
              prev.map((message) =>
                message.id === assistantId
                  ? { ...message, text: snapshot, streaming: true }
                  : message,
              ),
            );
          } else if (row.type === 'done') {
            raw = row.reply ?? raw;
            correction = toCard(row.correction);
            closed = row.status === 'closed';
          } else if (row.type === 'error') {
            throw new Error(row.message || 'turn failed');
          }
        }
      }
      const latest = await readState(sessionId);
      if (latest) {
        applySession(latest);
      } else {
        setMessages((prev) =>
          prev.map((message) => {
            if (message.id === userId) return { ...message, correction };
            if (message.id === assistantId) {
              return { ...message, text: raw, streaming: false };
            }
            return message;
          }),
        );
        if (closed) setStatus('closed');
      }
    } catch {
      setError(TALK.sessionError);
      setMessages((prev) =>
        prev.filter((message) => message.id !== assistantId),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex h-[100dvh] w-full max-w-[390px] flex-col bg-white">
      <header className="flex items-center gap-3 px-4 py-3">
        <Link
          href="/talk"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-v2-card text-v2-primary shadow-[var(--shadow-v2-soft)]"
          aria-label={TALK.back}
        >
          <Icon name="arrow_forward" size={24} />
        </Link>
        <h1 className="font-[family-name:var(--font-v2-display-ar)] text-xl font-bold text-v2-primary">
          {TALK.session}
        </h1>
      </header>

      {error ? (
        <p className="px-4 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
          {error}
        </p>
      ) : null}

      <SessionMessages
        messages={messages}
        nourLabel={TALK.nour}
        streamingLabel={TALK.streaming}
      />
      <div ref={bottomRef} />

      {status === 'closed' ? (
        <p className="px-4 py-4 text-center font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
          {TALK.sessionClosed}
        </p>
      ) : (
        <SessionComposer
          value={draft}
          placeholder={TALK.sessionPlaceholder}
          sendLabel={TALK.send}
          disabled={busy || !sessionId}
          onChange={setDraft}
          onSend={() => void send()}
        />
      )}
    </main>
  );
}
