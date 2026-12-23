'use client';

import { useEffect, useRef, useState } from 'react';
import { AudioButton } from '@/components/v2/AudioButton';
import { ExplainCard } from '@/components/v2/convo/ExplainCard';
import { isolatePtInText } from '@/components/v2/ui/isolatePt';
import type { ExplainCardData } from '@/lib/v2/convo/explain/types';

/** @deprecated Warm Editorial removed — Calm Kit is global. Kept for call-site compat. */
export type BubbleTone = 'warm' | 'calm';

export type BubbleSegment = { type: 'eg' | 'tl'; text: string };

type Props = {
  tl: string;
  /** @deprecated Unused in talk UI — pronunciation-in-Arabic is no longer shown. */
  say?: string;
  /** v5 tutor: EG + PT segments in one bubble. */
  segments?: BubbleSegment[];
  streaming?: boolean;
  /** Egyptian / MSA meaning — revealed via translate icon (or always in sceneMode). */
  meaningEg?: string;
  /** Teach coach strip inside the bubble (role-play). */
  coachEg?: string;
  /** Whether the coach strip is visible (paced reveal). */
  coachRevealed?: boolean;
  /** Typing indicator placeholder (… under avatar). */
  typing?: boolean;
  /** Auto-play TTS when the line finishes streaming (Batch 10 D9). */
  autoPlay?: boolean;
  /** Playback rate (Mais devagar). */
  playbackRate?: number;
  onPlayStart?: () => void;
  onPlayEnd?: () => void;
  /** Ignored — Calm Kit is the only bubble tone. */
  tone?: BubbleTone;
  /** Partner display name for calm header. */
  partnerName?: string;
  /** Azure pt-PT voice; when set, passed to /api/tts. */
  voice?: string;
  /** Increment to abort in-flight TTS (G2 reaction_reset). */
  ttsEpoch?: number;
  /** Format 3 scene: always show Arabic under the PT (legacy; prefer hidden + toggle). */
  alwaysShowMeaning?: boolean;
  /** Format 3 scene: suggestion chips under the latest bubble (after a mistake). */
  suggest?: string[];
  /** Called when the learner taps a suggest chip (fills input). */
  onSuggestChip?: (text: string) => void;
  /** Format 3: 💡 words (toggle locally; never a full sentence). */
  hintWords?: string;
  /** Disable the hint button while a turn is in flight. */
  hintDisabled?: boolean;
  /** v5 explain card nested in this bubble. */
  explain?: ExplainCardData;
  onExplainTry?: () => void;
};

function MeaningToggle({
  meaningEg,
  showMeaning,
  onToggle,
}: {
  meaningEg?: string;
  showMeaning: boolean;
  onToggle: () => void;
}) {
  if (meaningEg) {
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-label={showMeaning ? 'إخفاء المعنى' : 'معناها؟'}
        aria-pressed={showMeaning}
        className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--ft-sage)] hover:bg-[color-mix(in_srgb,var(--ft-mist)_40%,transparent)]"
      >
        <span className="material-symbols-rounded text-[20px]">translate</span>
      </button>
    );
  }
  return (
    <span
      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--ft-text-secondary)]/40"
      title="المعنى هيتضاف لاحقاً"
      aria-hidden
    >
      <span className="material-symbols-rounded text-[20px]">translate</span>
    </span>
  );
}

function CoachStrip({ eg }: { eg: string }) {
  return (
    <div
      dir="rtl"
      className="mt-2 rounded-xl bg-[color-mix(in_srgb,var(--ft-mist)_55%,transparent)] px-2.5 py-1.5 text-end font-[family-name:var(--font-ft-ar)] text-[12px] leading-snug text-[var(--ft-ink)]"
    >
      {isolatePtInText(eg)}
    </div>
  );
}

async function fetchTtsBlob(
  text: string,
  lang: 'pt' | 'ar',
  voice?: string,
): Promise<Blob | null> {
  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        lang,
        ...(lang === 'pt' && voice ? { voice } : {}),
      }),
    });
    if (!res.ok) return null;
    return await res.blob();
  } catch {
    return null;
  }
}

export function CharacterBubble({
  tl,
  segments,
  streaming,
  meaningEg,
  coachEg,
  coachRevealed = true,
  typing,
  autoPlay,
  playbackRate = 1,
  onPlayStart,
  onPlayEnd,
  partnerName = 'Inês',
  voice,
  ttsEpoch = 0,
  alwaysShowMeaning = false,
  suggest,
  onSuggestChip,
  hintWords,
  hintDisabled = false,
  explain,
  onExplainTry,
}: Props) {
  const [showMeaning, setShowMeaning] = useState(alwaysShowMeaning);
  const [showHintWords, setShowHintWords] = useState(false);
  const [playing, setPlaying] = useState(false);
  const playedRef = useRef<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const activeSegments =
    segments
      ?.filter((s) => s.text.trim().length > 0)
      .map((s) => ({
        type: s.type,
        text: s.text.trim(),
      })) ?? [];
  const hasSegments = activeSegments.length > 0;
  const ptText = hasSegments
    ? activeSegments
        .filter((s) => s.type === 'tl')
        .map((s) => s.text)
        .join(' ')
    : tl.trim();
  const playKey = hasSegments
    ? activeSegments.map((s) => `${s.type}:${s.text}`).join('|')
    : tl;

  useEffect(() => {
    audioRef.current?.pause();
    audioRef.current = null;
    playedRef.current = null;
    setPlaying(false);
  }, [ttsEpoch]);

  useEffect(() => {
    if (typing) return;
    if (!autoPlay || streaming) return;
    if (!ptText && !hasSegments) return;
    if (playedRef.current === playKey) return;
    playedRef.current = playKey;
    let cancelled = false;

    (async () => {
      try {
        onPlayStart?.();
        setPlaying(true);

        // Prefetch Egyptian (OmniTTS) in parallel — never blocks PT audio (§3.1).
        const egTexts = activeSegments
          .filter((s) => s.type === 'eg')
          .map((s) => s.text);
        for (const eg of egTexts) {
          void fetchTtsBlob(eg, 'ar');
        }

        const toPlay = ptText || activeSegments[0]?.text || '';
        if (!toPlay) {
          setPlaying(false);
          onPlayEnd?.();
          return;
        }
        const blob = await fetchTtsBlob(toPlay, 'pt', voice);
        if (!blob || cancelled) {
          setPlaying(false);
          onPlayEnd?.();
          return;
        }
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.playbackRate = playbackRate;
        audioRef.current = audio;
        audio.onended = () => {
          URL.revokeObjectURL(url);
          setPlaying(false);
          onPlayEnd?.();
        };
        await audio.play();
      } catch {
        setPlaying(false);
        onPlayEnd?.();
      }
    })();
    return () => {
      cancelled = true;
      audioRef.current?.pause();
    };
  }, [
    autoPlay,
    streaming,
    playKey,
    ptText,
    hasSegments,
    playbackRate,
    onPlayStart,
    onPlayEnd,
    typing,
    voice,
  ]);

  const hasContent =
    Boolean(tl.trim()) || hasSegments || streaming || typing;
  if (!hasContent) {
    return null;
  }

  return (
    <div className="flex max-w-[92%] flex-col items-start gap-1.5 self-start">
      <div className="relative w-full rounded-[20px] rounded-ss-md bg-[var(--ft-surface)] px-3.5 py-3 shadow-[var(--ft-shadow-soft)] ring-1 ring-[var(--ft-border)]">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              aria-hidden
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--ft-moss)] font-[family-name:var(--font-ft-ui)] text-[13px] font-semibold text-white ring-2 ring-[var(--ft-moss)]/40"
            >
              {partnerName.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <p className="font-[family-name:var(--font-ft-ui)] text-[12px] font-semibold text-[var(--ft-ink)]">
                {partnerName}
              </p>
              {typing || streaming || playing ? (
                <p className="font-[family-name:var(--font-ft-ar)] text-[10px] text-[var(--ft-text-secondary)]">
                  {typing ? '…' : 'نتحدث الآن'}
                </p>
              ) : null}
            </div>
          </div>
          {(streaming || playing) && (ptText || hasSegments) && !typing ? (
            <div
              className="flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--ft-mist)_30%,transparent)] px-2.5 py-1"
              aria-hidden
            >
              {[0, 1, 2, 3, 4].map((i) => (
                <span
                  key={i}
                  className="ft-wave-bar h-3"
                  style={{
                    animationDelay: `${i * 0.12}s`,
                    height: `${10 + (i % 3) * 4}px`,
                    background:
                      i % 2 === 0 ? 'var(--ft-sage)' : 'var(--ft-moss)',
                  }}
                />
              ))}
            </div>
          ) : null}
        </div>

        {typing ? (
          <p
            className="font-[family-name:var(--font-ft-ui)] text-[18px] tracking-widest text-[var(--ft-text-secondary)]"
            aria-label="تكتب…"
          >
            …
          </p>
        ) : (
          <>
            {hasSegments ? (
              <div className="flex flex-col gap-2">
                {activeSegments.map((seg, i) =>
                  seg.type === 'eg' ? (
                    <div
                      key={`eg-${i}`}
                      className="flex items-start justify-between gap-2"
                    >
                      <p
                        dir="rtl"
                        lang="ar"
                        className="flex-1 text-end font-[family-name:var(--font-ft-ar)] text-[15px] leading-snug text-[var(--ft-ink)]"
                      >
                        {isolatePtInText(seg.text)}
                      </p>
                      <AudioButton
                        text={seg.text}
                        lang="ar"
                        size="chip"
                        label="استمع"
                      />
                    </div>
                  ) : (
                    <p
                      key={`tl-${i}`}
                      dir="ltr"
                      lang="pt"
                      className="text-start font-[family-name:var(--font-ft-pt)] text-[16px] font-semibold leading-snug tracking-tight text-[var(--ft-ink)]"
                    >
                      {seg.text}
                      {streaming && i === activeSegments.length - 1 ? (
                        <span className="ms-0.5 inline-block h-3 w-1 animate-pulse rounded-sm bg-[var(--ft-sage)] align-middle" />
                      ) : null}
                    </p>
                  ),
                )}
              </div>
            ) : (
              <p
                dir="ltr"
                lang="pt"
                className="text-start font-[family-name:var(--font-ft-pt)] text-[16px] font-semibold leading-snug tracking-tight text-[var(--ft-ink)]"
              >
                {tl}
                {streaming ? (
                  <span className="ms-0.5 inline-block h-3 w-1 animate-pulse rounded-sm bg-[var(--ft-sage)] align-middle" />
                ) : null}
              </p>
            )}

            {alwaysShowMeaning && meaningEg ? (
              <p
                dir="rtl"
                className="mt-1.5 text-end font-[family-name:var(--font-ft-ar)] text-[12px] leading-snug text-[var(--ft-text-secondary)]"
              >
                {meaningEg}
              </p>
            ) : showMeaning && meaningEg ? (
              <p
                dir="rtl"
                className="mt-2 border-t border-[var(--ft-border)] pt-2 text-end font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-ink)]"
              >
                {meaningEg}
              </p>
            ) : null}

            {coachEg && coachRevealed ? <CoachStrip eg={coachEg} /> : null}
            {explain ? (
              <ExplainCard card={explain} onTry={onExplainTry} />
            ) : null}

            <div className="mt-2.5 flex items-center justify-between gap-2">
              {ptText ? (
                <AudioButton text={ptText} lang="pt" size="chip" label="استمع" />
              ) : (
                <span />
              )}
              {alwaysShowMeaning || hasSegments ? (
                <span />
              ) : (
                <MeaningToggle
                  meaningEg={meaningEg}
                  showMeaning={showMeaning}
                  onToggle={() => setShowMeaning((v) => !v)}
                />
              )}
            </div>
          </>
        )}
      </div>

      {suggest?.length && onSuggestChip ? (
        <div
          dir="rtl"
          className="flex w-full flex-wrap items-center gap-1.5 px-1"
        >
          <span className="font-[family-name:var(--font-ft-ar)] text-[11px] text-[var(--ft-text-secondary)]">
            ممكن تقول:
          </span>
          {suggest.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => onSuggestChip(chip)}
              className="rounded-lg bg-[color-mix(in_srgb,var(--ft-mist)_55%,transparent)] px-2.5 py-1 font-[family-name:var(--font-ft-pt)] text-[12px] text-[var(--ft-ink)] ring-1 ring-[var(--ft-border)]"
            >
              {chip}
            </button>
          ))}
        </div>
      ) : hintWords?.trim() ? (
        <div dir="rtl" className="flex w-full flex-col items-start gap-1 px-1">
          <button
            type="button"
            onClick={() => setShowHintWords((v) => !v)}
            disabled={hintDisabled}
            aria-pressed={showHintWords}
            className="rounded-lg px-2.5 py-1 font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-sage)] ring-1 ring-[var(--ft-border)] hover:bg-[color-mix(in_srgb,var(--ft-mist)_40%,transparent)] disabled:opacity-50"
          >
            💡
          </button>
          {showHintWords ? (
            <p
              dir="ltr"
              lang="pt"
              className="font-[family-name:var(--font-ft-pt)] text-[12px] text-[var(--ft-ink)]"
            >
              {hintWords}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
