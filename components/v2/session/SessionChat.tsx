'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TRANSLATIONS } from '@a-z-talkie/shared';
import type { ChatCorrectionData } from '@/components/v2/chat/ChatCorrectionCard';
import {
  ChatModePill,
  type ChatUiMode,
} from '@/components/v2/chat/ChatModePill';
import { ChatVoiceBar } from '@/components/v2/chat/ChatVoiceBar';
import { isNourAvatarEnabled } from '@/components/v2/chat/nourAvatarFlag';
import { stopChatTts } from '@/components/v2/chat/ttsPlayback';
import { VoiceStage } from '@/components/v2/chat/VoiceStage';
import { ConvoScenePill } from '@/components/v2/convoReview/ConvoScenePill';
import { SessionMessages, type SessionUiMessage } from './SessionMessages';
import {
  sessionPtLines,
  sessionTranslationFor,
} from './sessionDisplayHelpers';

const NourAvatar = dynamic(
  () =>
    import('@/components/v2/chat/NourAvatar').then((m) => m.NourAvatar),
  { ssr: false },
);

const TALK = TRANSLATIONS['ar-EG'].talk;
const STORAGE_KEY = 'v2.nour.session.id';
const UI_MODE_KEY = 'v2.chat.uiMode';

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
  translation_ar?: string | null;
  correction?: SessionCorrection | null;
};

type SessionEndSummary = {
  used?: string[];
};

type BootSession = {
  id: string;
  topic?: string | null;
  topicTitleEg?: string | null;
  status: string;
  messages: SessionStateMessage[];
  endSummary?: SessionEndSummary | null;
};

let bootInFlight: Promise<BootSession> | null = null;

function readStoredUiMode(): ChatUiMode {
  try {
    const v = localStorage.getItem(UI_MODE_KEY);
    if (v === 'chat' || v === 'voice') return v;
  } catch {
    /* ignore */
  }
  return 'voice';
}

async function startSession(opts?: { fresh?: boolean }): Promise<BootSession> {
  const res = await fetch('/api/v2/session/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic: 'seasons', fresh: Boolean(opts?.fresh) }),
  });
  if (!res.ok) throw new Error('start failed');
  const data = (await res.json()) as {
    session_id?: string;
    topic?: string;
    topic_title_eg?: string;
    status?: string;
    messages?: SessionStateMessage[];
  };
  if (!data.session_id) throw new Error('start failed');
  return {
    id: data.session_id,
    topic: data.topic ?? null,
    topicTitleEg: data.topic_title_eg ?? data.topic ?? null,
    status: data.status ?? 'active',
    messages: data.messages ?? [],
    endSummary: null,
  };
}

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
  return startSession();
}

function toCard(
  correction: SessionCorrection | null | undefined,
): ChatCorrectionData | null {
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
    id: `${message.role}-${index}`,
    role: message.role,
    text: message.text,
    translation_ar: message.translation_ar ?? null,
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

async function readState(sessionId: string): Promise<BootSession | null> {
  const res = await fetch(
    `/api/v2/session/state?session_id=${encodeURIComponent(sessionId)}`,
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    topic_title_eg?: string;
    session?: {
      id?: string;
      topic?: string;
      status?: string;
      messages?: SessionStateMessage[];
      end_summary?: SessionEndSummary | null;
    };
  };
  if (!data.session?.id) return null;
  return {
    id: data.session.id,
    topic: data.session.topic ?? null,
    topicTitleEg: data.topic_title_eg ?? data.session.topic ?? null,
    status: data.session.status ?? 'active',
    messages: data.session.messages ?? [],
    endSummary: data.session.end_summary ?? null,
  };
}

function SessionClosedCard({
  usedWords,
  busy,
  onReset,
}: {
  usedWords: string[];
  busy: boolean;
  onReset: () => void;
}) {
  return (
    <div className="w-full space-y-4 rounded-[20px] bg-[var(--ft-surface)] p-5 shadow-[var(--ft-shadow-soft)] ring-1 ring-[var(--ft-border)]">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-[var(--ft-mist)] text-2xl text-[var(--ft-sage)]">
          ✓
        </span>
        <h2 className="font-[family-name:var(--font-ft-ar)] text-lg font-bold text-[var(--ft-ink)]">
          {TALK.sessionClosed}
        </h2>
      </div>
      {usedWords.length > 0 ? (
        <div className="flex flex-wrap justify-center gap-2">
          {usedWords.slice(0, 8).map((label) => (
            <span
              key={label}
              className="rounded-full border border-[var(--ft-border)] bg-[var(--ft-mist)]/50 px-3 py-1 font-[family-name:var(--font-ft-pt)] text-xs text-[var(--ft-ink)]"
              dir="ltr"
            >
              {label}
            </span>
          ))}
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onReset}
          className="flex min-h-12 w-full items-center justify-center rounded-[var(--ft-radius-control)] bg-[var(--ft-sage)] font-[family-name:var(--font-ft-ar)] text-sm font-bold text-[var(--ft-on-sage)] disabled:opacity-50"
        >
          {TALK.sessionReset}
        </button>
        <Link
          href="/talk"
          className="flex min-h-11 w-full items-center justify-center rounded-[var(--ft-radius-control)] border border-[var(--ft-border)] bg-white font-[family-name:var(--font-ft-ar)] text-sm font-semibold text-[var(--ft-ink)]"
        >
          {TALK.back}
        </Link>
      </div>
    </div>
  );
}

export function SessionChat() {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [topicTitle, setTopicTitle] = useState<string | null>(null);
  const [status, setStatus] = useState<'active' | 'closed'>('active');
  const [messages, setMessages] = useState<SessionUiMessage[]>([]);
  const [endSummary, setEndSummary] = useState<SessionEndSummary | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uiMode, setUiMode] = useState<ChatUiMode>('voice');
  const [stageAutoPlay, setStageAutoPlay] = useState(false);
  const [flushSignal, setFlushSignal] = useState(0);
  const [listening, setListening] = useState(false);
  const [micStream, setMicStream] = useState<MediaStream | null>(null);
  const [openMeanings, setOpenMeanings] = useState<Record<string, boolean>>({});
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const flushReveal = useCallback(() => {
    setFlushSignal((n) => n + 1);
  }, []);

  const setUiModePersist = useCallback(
    (next: ChatUiMode) => {
      setUiMode(next);
      try {
        localStorage.setItem(UI_MODE_KEY, next);
      } catch {
        /* ignore */
      }
      stopChatTts();
      flushReveal();
      setStageAutoPlay(false);
      setListening(false);
      setMicStream(null);
    },
    [flushReveal],
  );

  useEffect(() => {
    setUiMode(readStoredUiMode());
  }, []);

  const applySession = useCallback((session: BootSession) => {
    setSessionId(session.id);
    if (session.topicTitleEg) setTopicTitle(session.topicTitleEg);
    setStatus(session.status === 'closed' ? 'closed' : 'active');
    setMessages(fromState(session.messages));
    setEndSummary(session.endSummary ?? null);
    try {
      localStorage.setItem(STORAGE_KEY, session.id);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    let alive = true;
    setBusy(true);
    setError(null);
    const pending = bootInFlight ?? loadOrStartSession();
    bootInFlight = pending;
    void pending
      .then((session) => {
        if (alive) {
          setStageAutoPlay(false);
          applySession(session);
        }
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
      stopChatTts();
    };
  }, [applySession]);

  useEffect(() => {
    if (uiMode !== 'chat') return;
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, busy, uiMode, status]);

  async function resetFresh() {
    if (busy) return;
    stopChatTts();
    flushReveal();
    setBusy(true);
    setError(null);
    setOpenMeanings({});
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    try {
      const session = await startSession({ fresh: true });
      setStageAutoPlay(true);
      applySession(session);
    } catch {
      setError(TALK.sessionError);
    } finally {
      setBusy(false);
    }
  }

  async function send(textOverride: string) {
    const text = textOverride.trim();
    if (!sessionId || !text || busy || status !== 'active') return;
    stopChatTts();
    flushReveal();
    const nextUserIndex = messages.length;
    const nextAssistantIndex = messages.length + 1;
    const userId = `user-${nextUserIndex}`;
    const assistantId = `assistant-${nextAssistantIndex}`;
    setStageAutoPlay(true);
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
      let translationAr: string | null = null;
      let correction: ChatCorrectionData | null = null;
      let closed = false;
      let summary: SessionEndSummary | null = null;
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
            translation_ar?: string | null;
            status?: string;
            correction?: SessionCorrection | null;
            end_summary?: SessionEndSummary | null;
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
            translationAr = row.translation_ar ?? null;
            correction = toCard(row.correction);
            closed = row.status === 'closed';
            if (row.end_summary) summary = row.end_summary;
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
              return {
                ...message,
                text: raw,
                translation_ar: translationAr,
                streaming: false,
              };
            }
            return message;
          }),
        );
        if (summary) setEndSummary(summary);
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

  const voiceState = useMemo(() => {
    const assistantCount = messages.filter(
      (message) => message.role === 'assistant',
    ).length;
    const latestAssistant = [...messages]
      .reverse()
      .find((message) => message.role === 'assistant');
    const lastUserIndex = messages.findLastIndex(
      (message) => message.role === 'user',
    );
    const lastAssistantIndex = messages.findLastIndex(
      (message) => message.role === 'assistant',
    );
    const latestCorrectedUser = [...messages]
      .reverse()
      .find((message) => message.role === 'user' && message.correction);
    const latestCorrection =
      latestCorrectedUser &&
      (lastUserIndex === messages.findIndex((m) => m === latestCorrectedUser) ||
        lastAssistantIndex - 1 ===
          messages.findIndex((m) => m === latestCorrectedUser))
        ? latestCorrectedUser.correction ?? null
        : null;
    const lines = latestAssistant ? sessionPtLines(latestAssistant.text) : [];
    const translation = latestAssistant
      ? sessionTranslationFor(latestAssistant)
      : null;
    const translations: Record<string, string> =
      lines.length > 0 && translation
        ? { [lines.at(-1)!.text]: translation }
        : {};
    return {
      stageKey: `${sessionId ?? 'boot'}-a-${assistantCount}`,
      latestAssistant,
      latestCorrection,
      lines,
      translations,
    };
  }, [messages, sessionId]);

  const usedWords = endSummary?.used ?? [];

  return (
    <div className="v2-free-talk mx-auto flex h-[100dvh] w-full max-w-[390px] flex-col overflow-hidden bg-[var(--ft-canvas,#f7faf8)]">
      <header className="relative flex items-center gap-2 border-b border-[var(--ft-border)] bg-white px-3 py-2">
        <Link
          href="/talk"
          className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--ft-ink)]"
          aria-label={TALK.back}
        >
          <span className="material-symbols-rounded">arrow_forward</span>
        </Link>
        <div className="min-w-0 flex-1">
          <p className="font-[family-name:var(--font-ft-pt)] text-[16px] font-semibold text-[var(--ft-ink)]">
            {TALK.session}
          </p>
          {topicTitle ? (
            <div className="mt-0.5">
              <ConvoScenePill label={topicTitle} />
            </div>
          ) : null}
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void resetFresh()}
          className="shrink-0 rounded-full border border-[var(--ft-border)] bg-[var(--ft-mist)]/50 px-3 py-1.5 font-[family-name:var(--font-ft-ar)] text-[12px] font-semibold text-[var(--ft-ink)] disabled:opacity-50"
        >
          {TALK.sessionReset}
        </button>
      </header>

      {isNourAvatarEnabled() ? <NourAvatar lipSync="all" /> : null}

      <div className="flex justify-center px-3 pb-1 pt-2">
        <ChatModePill mode={uiMode} onChange={setUiModePersist} />
      </div>

      {error ? (
        <div className="mx-3 mb-1 rounded-2xl border border-[var(--ft-border)] bg-white px-3 py-2 text-center font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-correction-text)]">
          {error}
        </div>
      ) : null}

      {busy && messages.length === 0 ? (
        <p className="mt-8 flex-1 px-3 text-center font-[family-name:var(--font-ft-ar)] text-[var(--ft-ink)]">
          {TALK.loading}
        </p>
      ) : uiMode === 'voice' ? (
        status === 'closed' ? (
          <div className="flex flex-1 flex-col overflow-y-auto px-3 py-3">
            <SessionClosedCard
              usedWords={usedWords}
              busy={busy}
              onReset={() => void resetFresh()}
            />
          </div>
        ) : (
          <VoiceStage
            key={voiceState.stageKey}
            lines={voiceState.lines}
            streaming={Boolean(voiceState.latestAssistant?.streaming)}
            autoPlay={stageAutoPlay}
            busy={busy}
            listening={listening}
            micStream={micStream}
            correction={voiceState.latestCorrection}
            flushSignal={flushSignal}
            translations={voiceState.translations}
            openMeanings={openMeanings}
            onToggleMeaning={(tl) =>
              setOpenMeanings((prev) => ({
                ...prev,
                [tl]: !prev[tl],
              }))
            }
          />
        )
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <SessionMessages
            messages={messages}
            nourLabel={TALK.nour}
            streamingLabel={TALK.streaming}
            showTranslationLabel={TALK.showTranslation}
            hideTranslationLabel={TALK.hideTranslation}
            listenLabel={TALK.listen}
            bottomRef={status === 'active' ? bottomRef : undefined}
          />
          {status === 'closed' ? (
            <div className="px-3 pb-3">
              <SessionClosedCard
                usedWords={usedWords}
                busy={busy}
                onReset={() => void resetFresh()}
              />
              <div ref={bottomRef} />
            </div>
          ) : null}
        </div>
      )}

      {status === 'active' ? (
        <ChatVoiceBar
          busy={busy || !sessionId}
          thinking={busy}
          layout={uiMode}
          onSend={(text) => void send(text)}
          onRevealFlush={flushReveal}
          onBargeIn={flushReveal}
          onListeningChange={(on, stream) => {
            setListening(on);
            setMicStream(stream);
          }}
        />
      ) : null}
    </div>
  );
}
