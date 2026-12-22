'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createIncrementalPtParser,
  extractPtOnly,
  parsePtReply,
  stripTaskTags,
  type ChatLine,
} from '@/lib/v2/chat/parsePtSpans';
import type { ChatMessage, ChatTurnMetrics } from '@/lib/v2/chat/types';
import {
  ChatBubble,
  type ChatBlockCompleteData,
  type ChatLeaveChipData,
  type ChatRepeatCardData,
} from './ChatBubble';
import {
  ChatCorrectionCard,
  type ChatCorrectionData,
} from './ChatCorrectionCard';
import { ChatModePill, type ChatUiMode } from './ChatModePill';
import { ChatVoiceBar } from './ChatVoiceBar';
import { LessonStagePill } from './LessonStagePill';
import { useTtsWarmup } from '@/components/v2/convo/useTtsWarmup';
import { stopChatTts } from './ttsPlayback';
import {
  getChatTtsMetrics,
  subscribeChatTtsMetrics,
  summarizeChatTtsMetrics,
  type ChatTtsMetricsSnapshot,
} from './ttsMetrics';
import { VoiceStage } from './VoiceStage';
import { isNourAvatarEnabled } from './nourAvatarFlag';
import { AiConsentCard } from './AiConsentCard';
import { isAiConsentRequired } from './aiConsent';

const NourAvatar = dynamic(
  () => import('./NourAvatar').then((m) => m.NourAvatar),
  { ssr: false },
);

/** Free talk only — no lesson prompts (§0). */
const FREE_STARTERS = [
  'يلا ندردش عن يومي',
  'Olá, tudo bem?',
  'إيه أخبارك؟',
];

const DEV_PANEL_KEY = 'v2-chat-dev-panel';
const UI_MODE_KEY = 'v2.chat.uiMode';

function envDevPanelOn(): boolean {
  const raw = process.env.NEXT_PUBLIC_V2_CHAT_DEV_PANEL?.trim().toLowerCase();
  return raw === 'true' || raw === '1' || raw === 'yes';
}

function readStoredUiMode(): ChatUiMode {
  try {
    const v = localStorage.getItem(UI_MODE_KEY);
    if (v === 'chat' || v === 'voice') return v;
  } catch {
    /* ignore */
  }
  return 'voice';
}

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
      task?: string | null;
      repeat?: ChatRepeatCardData | null;
      fix?: import('./chatCards').ChatFixCardData | null;
      leaveChips?: ChatLeaveChipData[] | null;
      blockComplete?: ChatBlockCompleteData | null;
      streaming?: boolean;
      autoPlay?: boolean;
      /** Card revealed (paced) — gates mic focus. */
      cardReady?: boolean;
    };

function assistantFromRaw(
  id: string,
  raw: string,
  opts?: {
    streaming?: boolean;
    autoPlay?: boolean;
    task?: string | null;
    repeat?: ChatRepeatCardData | null;
    fix?: import('./chatCards').ChatFixCardData | null;
    leaveChips?: ChatLeaveChipData[] | null;
    blockComplete?: ChatBlockCompleteData | null;
  },
): Extract<UiMessage, { kind: 'assistant' }> {
  const body = stripTaskTags(raw);
  return {
    id,
    kind: 'assistant',
    lines: body.trim() ? parsePtReply(body) : [],
    task: opts?.task ?? null,
    repeat: opts?.repeat ?? null,
    fix: opts?.fix ?? null,
    leaveChips: opts?.leaveChips ?? null,
    blockComplete: opts?.blockComplete ?? null,
    streaming: opts?.streaming,
    autoPlay: opts?.autoPlay,
    cardReady: false,
  };
}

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

type ChatModeProp = 'free' | 'custom';

type StartResult = {
  session_id?: string;
  messages?: ChatMessage[];
  lesson?: { status?: string; plan?: { topic_eg?: string } } | null;
  error?: string;
  ok?: boolean;
  status?: number;
};

/** Shared across Strict Mode remounts so boot only hits /start once (per mode). */
const bootStartPromises = new Map<string, Promise<StartResult>>();

function bootStartKey(mode: ChatModeProp, bankTopicId?: string | null) {
  return `${mode}:${bankTopicId ?? ''}`;
}

function fetchChatStart(opts: {
  mode: ChatModeProp;
  fresh?: boolean;
  bankTopicId?: string | null;
}) {
  const key = bootStartKey(opts.mode, opts.bankTopicId);
  // Reuse in-flight/completed boot (incl. fresh free) so Strict Mode remount
  // does not create a second session.
  if (bootStartPromises.has(key)) {
    return bootStartPromises.get(key)!;
  }
  const body: Record<string, unknown> = { mode: opts.mode };
  if (opts.fresh || opts.bankTopicId) body.fresh = true;
  if (opts.bankTopicId) body.bank_topic_id = opts.bankTopicId;
  const p = fetch('/api/v2/chat/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
    .then(async (res) => {
      const data = (await res.json()) as StartResult;
      return { ...data, ok: res.ok, status: res.status };
    })
    .then((data) => {
      // Failed starts must not stick across consent retry / remount.
      if (!data.ok || !data.session_id) bootStartPromises.delete(key);
      return data;
    });
  bootStartPromises.set(key, p);
  return p;
}

export type ChatSessionProps = {
  mode?: ChatModeProp;
  /** Custom: start a bank topic immediately. */
  bankTopicId?: string | null;
  /** Custom: first learner line for live planner («علّمني…»). */
  initialTeachText?: string | null;
  backHref?: string;
};

export function ChatSession({
  mode = 'free',
  bankTopicId = null,
  initialTeachText = null,
  backHref = '/talk',
}: ChatSessionProps) {
  useTtsWarmup();
  const customMode = mode === 'custom';
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [devPanel, setDevPanel] = useState(false);
  const [devFlagOn, setDevFlagOn] = useState(false);
  const [uiMode, setUiMode] = useState<ChatUiMode>('voice');
  const [bootError, setBootError] = useState<string | null>(null);
  const [needsConsent, setNeedsConsent] = useState(false);
  const [metrics, setMetrics] = useState<ChatTurnMetrics | null>(null);
  const [ttsMetrics, setTtsMetrics] = useState<ChatTtsMetricsSnapshot | null>(
    null,
  );
  const [translations, setTranslations] = useState<Record<string, string>>({});
  /** Which PT keys have their Arabic meaning visible (hidden by default). */
  const [openMeanings, setOpenMeanings] = useState<Record<string, boolean>>(
    {},
  );
  const [hint, setHint] = useState<HintState>(null);
  const [hintBusy, setHintBusy] = useState(false);
  const [fillText, setFillText] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [lessonActive, setLessonActive] = useState(false);
  const [lessonPaused, setLessonPaused] = useState(false);
  const [flushSignal, setFlushSignal] = useState(0);
  const [listening, setListening] = useState(false);
  const [micStream, setMicStream] = useState<MediaStream | null>(null);
  const flushReveal = useCallback(() => {
    setFlushSignal((n) => n + 1);
  }, []);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const starting = useRef(false);
  const bootstrapped = useRef(false);
  const [pendingBootstrap, setPendingBootstrap] = useState<
    'open_lesson' | 'teach' | null
  >(null);

  useEffect(() => {
    if (!(devPanel && (devFlagOn || envDevPanelOn()))) {
      setTtsMetrics(null);
      return;
    }
    setTtsMetrics(getChatTtsMetrics());
    return subscribeChatTtsMetrics(setTtsMetrics);
  }, [devPanel, devFlagOn]);

  useEffect(() => {
    setUiMode(readStoredUiMode());
    const flag =
      envDevPanelOn() ||
      (() => {
        try {
          return localStorage.getItem(DEV_PANEL_KEY) === '1';
        } catch {
          return false;
        }
      })();
    setDevFlagOn(flag);
    setDevPanel(flag);
  }, []);

  const setUiModePersist = useCallback((next: ChatUiMode) => {
    setUiMode(next);
    try {
      localStorage.setItem(UI_MODE_KEY, next);
    } catch {
      /* ignore */
    }
    stopChatTts();
    flushReveal();
    // Avoid replaying TTS when remounting the other mode's reveal hook.
    setMessages((prev) =>
      prev.map((m) =>
        m.kind === 'assistant' && m.autoPlay ? { ...m, autoPlay: false } : m,
      ),
    );
  }, [flushReveal]);

  const toggleDevPanel = useCallback(() => {
    setDevPanel((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(DEV_PANEL_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      setDevFlagOn(next || envDevPanelOn());
      return next;
    });
    setMenuOpen(false);
  }, []);

  const scrollDown = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const loadSession = useCallback(
    async (fresh = false) => {
      setBootError(null);
      setBusy(true);
      try {
        const data = await fetchChatStart({
          mode,
          fresh: fresh || Boolean(bankTopicId) || Boolean(initialTeachText),
          bankTopicId: bankTopicId || null,
        });
        if (!data.ok || !data.session_id) {
          if (isAiConsentRequired(data.error, data.status)) {
            setNeedsConsent(true);
            setBootError(null);
            return null;
          }
          setNeedsConsent(false);
          setBootError(data.error || 'مقدرناش نفتح المحادثة');
          return null;
        }
        setNeedsConsent(false);
        setSessionId(data.session_id);
        const ui: UiMessage[] = (data.messages ?? []).map((m, i) =>
          m.role === 'user'
            ? { id: `h-u-${i}`, kind: 'user', text: m.text }
            : assistantFromRaw(`h-a-${i}`, m.text, { autoPlay: false }),
        );
        setMessages(ui);
        setHint(null);
        setMetrics(null);
        setStatusNote(null);
        setLessonActive(customMode && data.lesson?.status === 'active');
        setLessonPaused(customMode && data.lesson?.status === 'paused');
        return data;
      } catch {
        setBootError('مقدرناش نفتح المحادثة');
        return null;
      } finally {
        setBusy(false);
      }
    },
    [mode, bankTopicId, initialTeachText, customMode],
  );

  const applyBootResult = useCallback(
    (data: StartResult | null) => {
      if (!data?.session_id || bootstrapped.current) return;
      bootstrapped.current = true;
      if (customMode && bankTopicId && data.lesson?.status === 'active') {
        setPendingBootstrap('open_lesson');
      } else if (customMode && initialTeachText?.trim()) {
        setPendingBootstrap('teach');
      }
    },
    [customMode, bankTopicId, initialTeachText],
  );

  useEffect(() => {
    if (starting.current) return;
    starting.current = true;
    void (async () => {
      // كلام حر: always a new empty session on open (not resume).
      const data = await loadSession(mode === 'free');
      applyBootResult(data);
    })();
    return () => {
      if (mode !== 'free') return;
      // Defer so Strict Mode remount can reuse the in-flight boot promise.
      const key = bootStartKey('free', null);
      window.setTimeout(() => {
        bootStartPromises.delete(key);
      }, 0);
    };
  }, [loadSession, applyBootResult, mode, customMode, bankTopicId, initialTeachText]);

  const onConsentAgreed = useCallback(async () => {
    setNeedsConsent(false);
    bootStartPromises.delete(bootStartKey(mode, bankTopicId || null));
    const data = await loadSession(mode === 'free');
    applyBootResult(data);
  }, [mode, bankTopicId, loadSession, applyBootResult]);

  useEffect(() => {
    if (uiMode === 'chat') scrollDown();
  }, [messages, scrollDown, uiMode]);

  async function send(
    text: string,
    opts?: {
      quit_lesson?: boolean;
      continue_lesson?: boolean;
      pause_lesson?: boolean;
      resume_lesson?: boolean;
      open_lesson?: boolean;
    },
  ) {
    if (!sessionId || busy || (!text.trim() && !opts?.open_lesson)) return;
    const userText = text.trim() || (opts?.open_lesson ? 'يلا نبدأ' : '');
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
    setStatusNote(null);

    const splitter = createIncrementalPtParser();
    let raw = '';

    if (!opts?.quit_lesson && !opts?.open_lesson && !lessonActive) {
      const lastAsst = [...messages]
        .reverse()
        .find((m) => m.kind === 'assistant');
      const character_tl =
        lastAsst && lastAsst.kind === 'assistant'
          ? lastAsst.lines
              .flatMap((l) =>
                l.spans.filter((s) => s.kind === 'pt').map((s) => s.text),
              )
              .join(' ')
              .trim() ||
            extractPtOnly(lastAsst.lines.map((l) => l.text).join('\n'))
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
    }

    try {
      const res = await fetch('/api/v2/chat/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: sessionId,
          text: userText,
          ...(opts?.quit_lesson ? { quit_lesson: true } : {}),
          ...(opts?.continue_lesson ? { continue_lesson: true } : {}),
          ...(opts?.pause_lesson ? { pause_lesson: true } : {}),
          ...(opts?.resume_lesson ? { resume_lesson: true } : {}),
          ...(opts?.open_lesson ? { open_lesson: true } : {}),
        }),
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
            tl?: string;
            ar?: string;
          };
          if (e.type === 'status' && e.message) {
            setStatusNote(e.message);
          } else if (e.type === 'meaning' && e.tl && e.ar) {
            const tl = e.tl;
            const ar = e.ar;
            setTranslations((prev) =>
              prev[tl] ? prev : { ...prev, [tl]: ar },
            );
          } else if (e.type === 'delta' && e.text) {
            setStatusNote(null);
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
            setStatusNote(null);
            splitter.flush();
            if (e.reply != null) {
              const lessonTask = e.metrics?.lesson?.task_eg ?? null;
              const repeat = e.metrics?.lesson?.repeat ?? null;
              const fix = e.metrics?.lesson?.fix ?? null;
              const leaveChips = e.metrics?.lesson?.chips ?? null;
              const blockComplete = e.metrics?.lesson?.block_complete ?? null;
              const final = assistantFromRaw(asstId, e.reply, {
                streaming: false,
                autoPlay: true,
                task: lessonTask,
                repeat: repeat
                  ? {
                      target_tl: repeat.target_tl,
                      changes: repeat.changes,
                      attempts: repeat.attempts,
                    }
                  : null,
                fix: fix?.corrected_tl
                  ? {
                      corrected_tl: fix.corrected_tl,
                      feedback_eg: fix.feedback_eg,
                      original: fix.original,
                    }
                  : null,
                leaveChips: leaveChips?.length ? leaveChips : null,
                blockComplete,
              });
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === asstId && m.kind === 'assistant' ? final : m,
                ),
              );
            } else {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === asstId && m.kind === 'assistant'
                    ? { ...m, streaming: false, autoPlay: true }
                    : m,
                ),
              );
            }
            if (e.metrics) {
              setMetrics(e.metrics);
              if (customMode) {
                setLessonActive(e.metrics.lesson?.status === 'active');
                setLessonPaused(
                  e.metrics.lesson_paused === true ||
                    e.metrics.lesson?.status === 'paused',
                );
              } else {
                setLessonActive(false);
                setLessonPaused(false);
              }
            }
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

  useEffect(() => {
    if (!pendingBootstrap || !sessionId || busy) return;
    const kind = pendingBootstrap;
    setPendingBootstrap(null);
    if (kind === 'open_lesson') {
      void send('يلا نبدأ', { open_lesson: true });
    } else if (kind === 'teach' && initialTeachText?.trim()) {
      void send(initialTeachText.trim());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- bootstrap once after start
  }, [pendingBootstrap, sessionId, busy]);

  function onToggleMeaning(tl: string, context?: string) {
    setOpenMeanings((prev) => {
      const opening = !prev[tl];
      // Meanings normally arrive on the turn SSE (`meaning` events).
      // Fallback POST only when opening and the stream missed this span.
      if (opening && !translations[tl]) {
        void (async () => {
          try {
            const res = await fetch('/api/v2/chat/translate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ text: tl, context: context || tl }),
            });
            if (!res.ok) return;
            const data = (await res.json()) as { ar?: string };
            if (data.ar) {
              setTranslations((t) =>
                t[tl] ? t : { ...t, [tl]: data.ar! },
              );
            }
          } catch {
            /* stream miss / offline */
          }
        })();
      }
      return { ...prev, [tl]: opening };
    });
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
    stopChatTts();
    bootStartPromises.clear();
    await loadSession(true);
  }

  const empty = messages.length === 0 && !busy;
  const openTask = [...messages]
    .reverse()
    .find((m): m is Extract<UiMessage, { kind: 'assistant' }> =>
      m.kind === 'assistant' &&
      Boolean(m.task || m.repeat) &&
      !m.streaming &&
      Boolean(m.cardReady),
    );
  const taskFocusKey = openTask
    ? `${openTask.id}:${(openTask.task || openTask.repeat?.target_tl || '').slice(0, 40)}`
    : null;

  const latestAssistant = [...messages]
    .reverse()
    .find((m): m is Extract<UiMessage, { kind: 'assistant' }> =>
      m.kind === 'assistant',
    );
  const latestUserWithCorrection = [...messages]
    .reverse()
    .find(
      (m): m is Extract<UiMessage, { kind: 'user' }> =>
        m.kind === 'user' && Boolean(m.correction),
    );

  const lessonStage =
    customMode && metrics?.lesson
      ? {
          stage: (metrics.lesson.block_index ?? 0) + 1,
          taskIndex: Math.max(0, metrics.lesson.task_index ?? 0),
        }
      : null;

  const onLeaveChip = customMode
    ? (id: ChatLeaveChipData['id']) => {
        if (id === 'continue_lesson') {
          void send('نكمل الدرس', { continue_lesson: true });
        } else if (id === 'pause_lesson') {
          void send('ندردش عادي', { pause_lesson: true });
        }
      }
    : undefined;

  const markCardReady = (id: string) => {
    setMessages((prev) =>
      prev.map((x) =>
        x.id === id && x.kind === 'assistant' ? { ...x, cardReady: true } : x,
      ),
    );
  };

  const thinking = busy || Boolean(latestAssistant?.streaming);

  return (
    <div
      className={[
        'mx-auto flex h-[100dvh] w-full max-w-[390px] flex-col bg-[var(--ft-canvas,#f7faf8)]',
        !customMode && isNourAvatarEnabled() ? 'overflow-hidden' : '',
      ].join(' ')}
    >
      <header className="relative flex items-center gap-2 border-b border-[var(--ft-border)] bg-white px-3 py-2">
        <Link
          href={backHref}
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
            {devFlagOn || envDevPanelOn() ? (
              <button
                type="button"
                onClick={toggleDevPanel}
                className="block w-full rounded-xl px-3 py-2 text-start font-[family-name:var(--font-ft-ar)] text-[14px] hover:bg-[var(--ft-mist)]"
              >
                {devPanel ? 'إخفاء لوحة التطوير' : 'لوحة التطوير'}
              </button>
            ) : null}
          </div>
        ) : null}
      </header>

      {!customMode && isNourAvatarEnabled() ? <NourAvatar lipSync="all" /> : null}

      {customMode && (lessonActive || lessonPaused) ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-2" dir="rtl">
          {lessonActive && lessonStage ? (
            <LessonStagePill
              stage={lessonStage.stage}
              taskIndex={lessonStage.taskIndex}
            />
          ) : (
            <span />
          )}
          {lessonActive && !busy ? (
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-full border border-[var(--ft-border)] bg-white px-3 py-1.5 font-[family-name:var(--font-ft-ar)] text-[13px] shadow-sm"
              onClick={() => void send('خلّصنا الدرس', { quit_lesson: true })}
            >
              <span className="material-symbols-rounded text-[16px] text-[var(--ft-sage)]">
                check_circle
              </span>
              خلّصنا الدرس
            </button>
          ) : null}
          {lessonPaused && !busy ? (
            <button
              type="button"
              className="rounded-full border border-[var(--ft-sage)]/40 bg-white px-3 py-1.5 font-[family-name:var(--font-ft-ar)] text-[13px] shadow-sm"
              onClick={() => void send('كمّل الدرس', { resume_lesson: true })}
            >
              كمّل الدرس
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="flex justify-center px-3 pt-2 pb-1">
        <ChatModePill mode={uiMode} onChange={setUiModePersist} />
      </div>

      {needsConsent ? <AiConsentCard onAgreed={onConsentAgreed} /> : null}

      {bootError ? (
        <p
          dir="rtl"
          className="mx-3 mt-2 rounded-xl bg-[var(--ft-coach)] px-3 py-2 font-[family-name:var(--font-ft-ar)] text-[13px]"
        >
          {bootError}
        </p>
      ) : null}

      {metrics && devPanel && (devFlagOn || envDevPanelOn()) ? (
        <div className="px-3 pt-1 font-mono text-[10px] leading-snug text-[var(--ft-text-secondary)]">
          <p>
            mode: {mode} · teach: {metrics.teach ? 'yes' : 'no'}
            {metrics.explanation ? ' · explain' : ''} · task:{' '}
            {metrics.task ? 'yes' : 'no'} · {metrics.model}
            <br />
            ttft {metrics.ttft_ms}ms · in {metrics.input_tokens}
            {metrics.cached_input_tokens != null
              ? ` · cached ${metrics.cached_input_tokens}`
              : ''}
            {metrics.uncached_input_tokens != null
              ? ` · uncached ${metrics.uncached_input_tokens}`
              : ''}{' '}
            · out {metrics.output_tokens}
            {metrics.learner_line ? (
              <>
                <br />
                {metrics.learner_line}
              </>
            ) : null}
          </p>
          {metrics.teach_model_mismatch ? (
            <p className="mt-0.5 font-semibold text-red-600">
              Teach turn on {metrics.model}; expected{' '}
              {metrics.expected_teach_model}
            </p>
          ) : null}
          {metrics.lesson ? (
            <p className="mt-0.5">
              lesson: {metrics.lesson.topic_eg} · {metrics.lesson.step} · task{' '}
              {metrics.lesson.task_index >= 0
                ? metrics.lesson.task_index + 1
                : '—'}{' '}
              · attempts {metrics.lesson.attempts}
              {metrics.lesson.block_index != null
                ? ` · block ${metrics.lesson.block_index + 1}`
                : ''}
              {metrics.lesson.verdict
                ? ` · ${metrics.lesson.verdict}/${metrics.lesson.verdict_source ?? '?'}`
                : ''}
              {metrics.planner_ms != null
                ? ` · planner ${metrics.planner_ms}ms`
                : ''}
            </p>
          ) : null}
          {metrics.lesson?.trailer ? (
            <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words text-[10px] text-[var(--ft-text-secondary)]">
              trailer:{'\n'}
              {metrics.lesson.trailer}
            </pre>
          ) : null}
          {ttsMetrics ? (
            <p className="mt-0.5">
              {(() => {
                const s = summarizeChatTtsMetrics(ttsMetrics);
                const fmt = (n: number | null) =>
                  n == null ? '—' : `${Math.round(n)}ms`;
                const pct = (n: number | null) =>
                  n == null ? '—' : `${Math.round(n * 100)}%`;
                return (
                  <>
                    tts line→audio p50 {fmt(s.lineToAudioP50)} / p95{' '}
                    {fmt(s.lineToAudioP95)} · seg gap p50{' '}
                    {fmt(s.segmentGapP50)} / p95 {fmt(s.segmentGapP95)} · fail
                    pt {pct(s.failRatePt)} eg {pct(s.failRateEg)}
                  </>
                );
              })()}
            </p>
          ) : null}
        </div>
      ) : null}

      {statusNote ? (
        <p
          dir="rtl"
          className="mx-3 mt-1 font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]"
        >
          {statusNote}
        </p>
      ) : null}

      {uiMode === 'voice' ? (
        <VoiceStage
          lines={latestAssistant?.lines ?? []}
          streaming={latestAssistant?.streaming}
          autoPlay={latestAssistant?.autoPlay ?? false}
          busy={busy}
          listening={listening}
          micStream={micStream}
          task={customMode ? latestAssistant?.task ?? null : null}
          repeat={customMode ? latestAssistant?.repeat ?? null : null}
          fix={customMode ? latestAssistant?.fix ?? null : null}
          blockComplete={
            customMode ? latestAssistant?.blockComplete ?? null : null
          }
          leaveChips={customMode ? latestAssistant?.leaveChips ?? null : null}
          onLeaveChip={onLeaveChip}
          correction={
            !customMode || !lessonActive
              ? latestUserWithCorrection?.correction ?? null
              : null
          }
          onToggleMeaning={onToggleMeaning}
          translations={translations}
          openMeanings={openMeanings}
          flushSignal={flushSignal}
          onCardReady={() => {
            if (latestAssistant) markCardReady(latestAssistant.id);
          }}
          emptySlot={
            !customMode && empty ? (
              <div className="mb-4 flex flex-wrap justify-center gap-2">
                {FREE_STARTERS.map((s) => (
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
            ) : null
          }
        />
      ) : (
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-3 py-3">
          {!customMode && empty ? (
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {FREE_STARTERS.map((s) => (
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
                <div className="w-[85%] rounded-[20px] rounded-se-md bg-[var(--ft-sage)] px-3.5 py-2.5 text-[var(--ft-on-sage,#fff)]">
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
                leaveChips={customMode ? m.leaveChips : null}
                onLeaveChip={onLeaveChip}
                lines={m.lines}
                streaming={m.streaming}
                autoPlay={m.autoPlay}
                task={customMode ? m.task : null}
                repeat={customMode ? m.repeat : null}
                fix={customMode ? m.fix : null}
                blockComplete={customMode ? m.blockComplete : null}
                flushSignal={
                  m.id === latestAssistant?.id ? flushSignal : 0
                }
                enabled={uiMode === 'chat'}
                onCardReady={() => markCardReady(m.id)}
                onToggleMeaning={onToggleMeaning}
                translations={translations}
                openMeanings={openMeanings}
              />
            ),
          )}
          <div ref={bottomRef} />
        </div>
      )}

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
              void import('./ttsPlayback').then(({ playChatTts }) =>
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
        layout={uiMode}
        busy={busy || !sessionId}
        thinking={thinking}
        onSend={(t) => void send(t)}
        onHint={() => void onHint()}
        hintBusy={hintBusy}
        fillText={fillText}
        onFillConsumed={() => setFillText(null)}
        taskFocusKey={taskFocusKey}
        onRevealFlush={flushReveal}
        onBargeIn={flushReveal}
        onListeningChange={(on, stream) => {
          setListening(on);
          setMicStream(stream);
        }}
        sttLanguage={lessonActive ? 'pt-PT' : undefined}
      />
    </div>
  );
}
