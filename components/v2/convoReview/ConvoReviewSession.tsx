'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioButton } from '@/components/v2/AudioButton';
import {
  ChatModePill,
  type ChatUiMode,
} from '@/components/v2/chat/ChatModePill';
import { ChatVoiceBar } from '@/components/v2/chat/ChatVoiceBar';
import { AiConsentCard } from '@/components/v2/chat/AiConsentCard';
import {
  fetchHasAiConsent,
  isAiConsentRequired,
} from '@/components/v2/chat/aiConsent';
import type { ChatFixCardData } from '@/components/v2/chat/chatCards';
import { stopChatTts } from '@/components/v2/chat/ttsPlayback';
import { VoiceStage } from '@/components/v2/chat/VoiceStage';
import {
  fireNourAvatarHappy,
  isNourAvatarEnabled,
} from '@/components/v2/chat/nourAvatarFlag';
import { CharacterBubble } from '@/components/v2/convo/CharacterBubble';
import { LearnerBubble } from '@/components/v2/convo/LearnerBubble';
import { CorrectFixedPanel } from '@/components/v2/speech/CorrectFixedPanel';
import type { ChatLine } from '@/lib/v2/chat/parsePtSpans';
import { isolatePtInText } from '@/components/v2/ui/isolatePt';
import { ConvoEndCard } from './ConvoEndCard';
import { ConvoNourNote } from './ConvoNourNote';
import { ConvoScenePill } from './ConvoScenePill';
import { castDisplayName, castVoice } from './castUi';

const NourAvatar = dynamic(
  () =>
    import('@/components/v2/chat/NourAvatar').then((m) => m.NourAvatar),
  { ssr: false },
);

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
      kind: 'tip';
      text: string;
    }
  | {
      id: string;
      kind: 'also_say';
      tl: string;
    }
  | {
      id: string;
      kind: 'correct_fixed';
      learnerText: string;
      correctedTl: string;
      feedbackEg?: string;
      highlightWords?: string[];
      showRepeat?: boolean;
    };

type VoiceStageContent = {
  lines: ChatLine[];
  stageKey: string;
  fix: ChatFixCardData | null;
  hint: string | null;
  tip: string | null;
  alsoSay: string | null;
  meaningTl: string | null;
  meaningEg: string | null;
};

const BANNED_READY = /مش جاهز|لليوم\s*\d/u;
const UI_MODE_KEY = 'v2.chat.uiMode';

function splitEgLines(text: string): string[] {
  const parts = text
    .split(/(?<=[.!?؟…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length ? parts : [text.trim()].filter(Boolean);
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

function egLine(text: string): ChatLine {
  return { kind: 'eg', spans: [{ kind: 'eg', text }], text };
}

function ptLine(text: string, ptVoiceId?: string): ChatLine {
  return {
    kind: 'pt',
    spans: [{ kind: 'pt', text }],
    text,
    ptVoiceId,
  };
}

/** Latest nour + character prompt, plus trailing feedback for VoiceStage. */
function deriveVoiceStageContent(bubbles: Bubble[]): VoiceStageContent {
  let character: Extract<Bubble, { kind: 'character' }> | null = null;
  let nour: Extract<Bubble, { kind: 'nour' }> | null = null;
  let fixBubble: Extract<Bubble, { kind: 'correct_fixed' }> | null = null;
  let hint: string | null = null;
  let tip: string | null = null;
  let alsoSay: string | null = null;

  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i]!;
    if (b.kind === 'correct_fixed' && !fixBubble && !character) {
      fixBubble = b;
      continue;
    }
    if (b.kind === 'hint' && !hint && !character) {
      hint = b.text;
      continue;
    }
    if (b.kind === 'tip' && !tip && !character) {
      tip = b.text;
      continue;
    }
    if (b.kind === 'also_say' && !alsoSay && !character) {
      alsoSay = b.tl;
      continue;
    }
    if (b.kind === 'learner' && !character) {
      continue;
    }
    if (b.kind === 'character' && !character) {
      character = b;
      continue;
    }
    if (b.kind === 'nour' && character && !nour) {
      nour = b;
      break;
    }
    if (b.kind === 'scene' && character) {
      break;
    }
    if (b.kind === 'character' && character) {
      break;
    }
  }

  const lines: ChatLine[] = [];
  if (nour) {
    for (const t of nour.lines.slice(0, Math.max(1, nour.revealed))) {
      lines.push(egLine(t));
    }
  }
  if (character) {
    lines.push(ptLine(character.tl, castVoice(character.speaker)));
  }

  const fix: ChatFixCardData | null = fixBubble
    ? {
        original: fixBubble.learnerText,
        corrected_tl: fixBubble.correctedTl,
        feedback_eg: fixBubble.feedbackEg ?? null,
      }
    : null;

  return {
    lines,
    stageKey: character?.id ?? nour?.id ?? 'empty',
    fix,
    hint,
    tip,
    alsoSay,
    meaningTl: character?.tl ?? null,
    meaningEg: character?.ar ?? null,
  };
}

export function ConvoReviewSession({
  dayOverride,
}: {
  dayOverride?: number | null;
}) {
  const [phase, setPhase] = useState<
    'loading' | 'empty' | 'building' | 'flagged' | 'ready' | 'done' | 'error'
  >('loading');
  const [needsConsent, setNeedsConsent] = useState(false);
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
  const [uiMode, setUiMode] = useState<ChatUiMode>('voice');
  const [stageAutoPlay, setStageAutoPlay] = useState(true);
  const [flushSignal, setFlushSignal] = useState(0);
  const [listening, setListening] = useState(false);
  const [micStream, setMicStream] = useState<MediaStream | null>(null);
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [openMeanings, setOpenMeanings] = useState<Record<string, boolean>>({});
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const windowKeyRef = useRef<string | null>(null);
  const attemptByBeat = useRef<Record<string, number>>({});
  const threadRef = useRef<HTMLDivElement | null>(null);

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

  const voiceContent = useMemo(
    () => deriveVoiceStageContent(bubbles),
    [bubbles],
  );

  useEffect(() => {
    if (!voiceContent.meaningTl || !voiceContent.meaningEg) return;
    setTranslations((prev) => {
      if (prev[voiceContent.meaningTl!]) return prev;
      return { ...prev, [voiceContent.meaningTl!]: voiceContent.meaningEg! };
    });
  }, [voiceContent.meaningTl, voiceContent.meaningEg]);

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
    setStageAutoPlay(true);
    setBubbles(next);
  }, []);

  const start = useCallback(async () => {
    setPhase('loading');
    setMessage('بنجهّز المحادثة…');
    const hasConsent = await fetchHasAiConsent();
    if (hasConsent === false) {
      setNeedsConsent(true);
      setPhase('error');
      setMessage('');
      return;
    }
    setNeedsConsent(false);
    const res = await fetch('/api/v2/convo-review/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        day: dayOverride ?? undefined,
      }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (isAiConsentRequired(data?.error, res.status)) {
        setNeedsConsent(true);
        setPhase('error');
        setMessage('');
        return;
      }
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
      stopChatTts();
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

  // Reveal Nour lines one by one (chat mode pacing; voice uses VoiceStage)
  useEffect(() => {
    if (uiMode === 'voice') return;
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
  }, [bubbles, uiMode]);

  // In voice mode, reveal all Nour lines for the current stage promptly
  useEffect(() => {
    if (uiMode !== 'voice') return;
    setBubbles((prev) => {
      let changed = false;
      const next = prev.map((b) => {
        if (b.kind === 'nour' && b.revealed < b.lines.length) {
          changed = true;
          return { ...b, revealed: b.lines.length };
        }
        return b;
      });
      return changed ? next : prev;
    });
  }, [uiMode, voiceContent.stageKey]);

  useEffect(() => {
    if (uiMode !== 'chat') return;
    threadRef.current?.scrollTo({
      top: threadRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [bubbles, chips, phase, uiMode]);

  async function submit(extra?: {
    quit?: boolean;
    continue_scene?: boolean;
    text?: string;
    input_mode?: 'spoken' | 'typed';
  }) {
    if (!session || busy) return;
    stopChatTts();
    flushReveal();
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
      if (!res.ok && isAiConsentRequired(data?.error, res.status)) {
        setNeedsConsent(true);
        setBusy(false);
        return;
      }
      const add: Bubble[] = [];
      const verdict = String(data.verdict ?? '');
      const passVerdict =
        verdict === 'correct' ||
        verdict === 'correct_form' ||
        verdict === 'correct_fixed' ||
        verdict === 'fits_context';

      if (verdict === 'correct' || verdict === 'correct_fixed') {
        fireNourAvatarHappy();
      }

      if (passVerdict) {
        const attempts = beatId ? attemptByBeat.current[beatId] ?? 1 : 1;
        if (attempts === 1 && verdict !== 'correct_fixed') {
          setFirstTryCorrect((n) => n + 1);
        } else if (attempts === 1 && verdict === 'correct_fixed') {
          setFirstTryCorrect((n) => n + 1);
        }
        const mark =
          verdict === 'correct_fixed' ? ('fixed' as const) : ('correct' as const);
        setBubbles((prev) =>
          prev.map((b) =>
            b.kind === 'learner' && b.id.startsWith('me-')
              ? { ...b, mark }
              : b,
          ),
        );
      }

      // No standalone ack bubble — fold_ack already merged into narration_eg
      if (data.shown?.courtesy_tip_eg) {
        add.push({
          id: `tip-${Date.now()}`,
          kind: 'tip',
          text: String(data.shown.courtesy_tip_eg),
        });
      }

      const highlightWords = Array.isArray(data.shown?.highlight)
        ? (data.shown.highlight as Array<{ word?: string }>)
            .map((h) => h.word)
            .filter((w): w is string => Boolean(w))
        : undefined;

      if (
        (verdict === 'correct_fixed' ||
          verdict === 'gave_answer' ||
          verdict === 'fits_context') &&
        data.shown?.fix_line
      ) {
        add.push({
          id: `fix-${Date.now()}`,
          kind: 'correct_fixed',
          learnerText,
          correctedTl: String(data.shown.fix_line),
          feedbackEg: data.shown?.hint_eg
            ? String(data.shown.hint_eg)
            : undefined,
          highlightWords,
          showRepeat: Boolean(data.shown?.repeat_prompt),
        });
        if (verdict === 'gave_answer' && data.shown.fix_line) {
          setRevisit((r) =>
            r.includes(data.shown.fix_line)
              ? r
              : [...r, String(data.shown.fix_line)],
          );
        }
      }

      if (data.shown?.also_say_tl) {
        add.push({
          id: `also-${Date.now()}`,
          kind: 'also_say',
          tl: String(data.shown.also_say_tl),
        });
      }

      if (
        data.shown?.hint_eg &&
        !data.shown?.fix_line &&
        !passVerdict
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
      if (data.shown?.bridge_tl) {
        add.push({
          id: `bridge-${Date.now()}`,
          kind: 'character',
          speaker: data.shown?.speaker ?? session.current.speaker,
          tl: String(data.shown.bridge_tl),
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

      const hasNewPrompt = add.some(
        (b) => b.kind === 'character' || b.kind === 'nour',
      );
      if (hasNewPrompt) setStageAutoPlay(true);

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

  const chipsRow =
    phase === 'ready' && chips ? (
      <div className="mb-2 flex flex-wrap justify-center gap-2 px-3">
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
    ) : null;

  const voiceOverlays =
    uiMode === 'voice' && phase === 'ready' ? (
      <>
        {voiceContent.tip ? (
          <div
            className="mx-3 mb-1 rounded-2xl border border-[var(--ft-border)] bg-white/80 px-3 py-2"
            dir="rtl"
          >
            <p className="font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-ink)]">
              {isolatePtInText(voiceContent.tip)}
            </p>
          </div>
        ) : null}
        {voiceContent.hint ? (
          <div
            className="mx-3 mb-1 rounded-2xl border border-[var(--ft-border)] bg-white px-3 py-2 shadow-sm"
            dir="rtl"
          >
            <p className="font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-correction-text)]">
              {isolatePtInText(voiceContent.hint)}
            </p>
          </div>
        ) : null}
        {voiceContent.alsoSay ? (
          <div
            className="mx-3 mb-1 flex items-start gap-2 rounded-2xl border border-[var(--ft-sage)]/25 bg-[var(--ft-success-soft)] px-3 py-2"
            dir="rtl"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]">
                وكمان ممكن تقول:
              </p>
              <p
                className="font-[family-name:var(--font-ft-pt)] text-[15px] font-semibold text-[var(--ft-ink)]"
                dir="ltr"
              >
                {voiceContent.alsoSay}
              </p>
            </div>
            <AudioButton text={voiceContent.alsoSay} label="اسمع" size="chip" />
          </div>
        ) : null}
      </>
    ) : null;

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

      {isNourAvatarEnabled() ? (
        <NourAvatar lipSync="nour-eg" />
      ) : null}

      {phase === 'ready' || phase === 'done' ? (
        <div className="flex justify-center px-3 pt-2 pb-1">
          <ChatModePill mode={uiMode} onChange={setUiModePersist} />
        </div>
      ) : null}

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

      {needsConsent ? (
        <AiConsentCard
          onAgreed={() => {
            setNeedsConsent(false);
            void start();
          }}
        />
      ) : null}

      {!needsConsent && (phase === 'flagged' || phase === 'error') ? (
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
          {uiMode === 'voice' ? (
            phase === 'done' ? (
              <div className="flex flex-1 flex-col overflow-y-auto px-3 py-3">
                <ConvoEndCard
                  peopleCount={Math.max(1, people.size)}
                  firstTryCorrect={firstTryCorrect}
                  revisitLabels={revisit}
                />
              </div>
            ) : (
              <VoiceStage
                key={voiceContent.stageKey}
                lines={voiceContent.lines}
                autoPlay={stageAutoPlay}
                busy={busy}
                listening={listening}
                micStream={micStream}
                fix={voiceContent.fix}
                flushSignal={flushSignal}
                onToggleMeaning={(tl) => {
                  setOpenMeanings((prev) => ({
                    ...prev,
                    [tl]: !prev[tl],
                  }));
                }}
                translations={translations}
                openMeanings={openMeanings}
              />
            )
          ) : (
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
                      autoPlay={uiMode === 'chat'}
                    />
                  );
                }
                if (b.kind === 'learner') {
                  return (
                    <div
                      key={b.id}
                      className="flex w-fit min-w-[7.5rem] max-w-[85%] flex-col items-end gap-1 self-end"
                    >
                      <LearnerBubble tl={b.text} />
                      {b.mark === 'correct' || b.mark === 'fixed' ? (
                        <span className="px-1 font-[family-name:var(--font-ft-ar)] text-xs font-semibold text-[var(--ft-sage)]">
                          ✓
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
                      highlightWords={b.highlightWords}
                      onRepeat={b.showRepeat ? () => undefined : undefined}
                    />
                  );
                }
                if (b.kind === 'tip') {
                  return (
                    <div
                      key={b.id}
                      className="mx-0 rounded-2xl border border-[var(--ft-border)] bg-white/80 px-3 py-2"
                      dir="rtl"
                    >
                      <p className="font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-ink)]">
                        {isolatePtInText(b.text)}
                      </p>
                    </div>
                  );
                }
                if (b.kind === 'also_say') {
                  return (
                    <div
                      key={b.id}
                      className="flex items-start gap-2 rounded-2xl border border-[var(--ft-sage)]/25 bg-[var(--ft-success-soft)] px-3 py-2"
                      dir="rtl"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]">
                          وكمان ممكن تقول:
                        </p>
                        <p
                          className="font-[family-name:var(--font-ft-pt)] text-[15px] font-semibold text-[var(--ft-ink)]"
                          dir="ltr"
                        >
                          {b.tl}
                        </p>
                      </div>
                      <AudioButton text={b.tl} label="اسمع" size="chip" />
                    </div>
                  );
                }
                if (b.kind === 'hint') {
                  return (
                    <div
                      key={b.id}
                      className="mx-0 rounded-2xl border border-[var(--ft-border)] bg-white px-3 py-2 shadow-sm"
                      dir="rtl"
                    >
                      <p className="font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-correction-text)]">
                        {isolatePtInText(b.text)}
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
          )}

          {voiceOverlays}
          {chipsRow}

          {phase === 'ready' ? (
            <ChatVoiceBar
              busy={busy}
              thinking={busy}
              layout={uiMode}
              sttLanguage="pt-PT"
              onSend={(text, meta) =>
                void submit({
                  text,
                  input_mode: meta?.via === 'text' ? 'typed' : 'spoken',
                })
              }
              onHint={
                helpWords ? () => setFillHint(helpWords) : undefined
              }
              hintLabel="ساعدني أرد"
              fillText={fillHint}
              onFillConsumed={() => setFillHint(null)}
              onRevealFlush={flushReveal}
              onBargeIn={flushReveal}
              onListeningChange={(on, stream) => {
                setListening(on);
                setMicStream(stream);
              }}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}
