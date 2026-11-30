'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLibraryAudioClock } from '@/components/v2/library/player/useLibraryAudioClock';
import { prefersReducedMotion } from '@/components/v2/convo/paceDelay';
import type { LibraryEpisodeView, LibraryLine } from '@/lib/v2/library/types';
import { SpeakerBlob } from './SpeakerBlob';
import { StagePlayerBar } from './StagePlayerBar';
import { StageCaption } from './StageCaption';
import { StageWaveform } from './StageWaveform';
import { TranscriptSheet } from './TranscriptSheet';
import { WordSheet } from './WordSheet';

const MEANING_PREF_KEY = 'v2.library.showAllMeanings';

type Props = {
  episode: LibraryEpisodeView;
  durationS: number;
  onEnded?: () => void;
  showBack?: boolean;
};

export function StagePlayer({
  episode,
  durationS,
  onEnded,
  showBack = true,
}: Props) {
  const router = useRouter();
  const [reducedMotion, setReducedMotion] = useState(false);
  const [volume, setVolume] = useState(1);
  const [thirdVoice, setThirdVoice] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [meaningOpen, setMeaningOpen] = useState(false);
  const [showAllMeanings, setShowAllMeanings] = useState(false);
  const [wordSheet, setWordSheet] = useState<{
    word: string;
    say?: string;
    meaning_ar?: string;
    lemma?: string;
  } | null>(null);

  const lines = useMemo(() => episode.lines, [episode.lines]);
  const clock = useLibraryAudioClock({
    mode: 'fixture',
    lines,
    durationS,
  });

  useEffect(() => {
    setReducedMotion(prefersReducedMotion());
    try {
      setShowAllMeanings(localStorage.getItem(MEANING_PREF_KEY) === '1');
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (
      clock.currentTime >= durationS - 0.05 &&
      !clock.playing &&
      clock.currentTime > 0
    ) {
      onEnded?.();
    }
  }, [clock.currentTime, clock.playing, durationS, onEnded]);

  useEffect(() => {
    const main = new Set(episode.cast.slice(0, 2).map((c) => c.key));
    if (
      clock.activeSpeaker &&
      !main.has(clock.activeSpeaker) &&
      !clock.isShortLine
    ) {
      setThirdVoice(clock.activeSpeaker);
    } else {
      setThirdVoice(null);
    }
  }, [clock.activeSpeaker, clock.isShortLine, episode.cast]);

  const speakerA = episode.cast[0];
  const speakerB = episode.cast[1];
  const accent =
    episode.cast.find((c) => c.key === clock.highlightSpeaker)?.accent ??
    episode.cast.find((c) => c.key === clock.activeSpeaker)?.accent ??
    'var(--color-v2-cast-a)';

  const repeatLine = () => {
    if (clock.lineIndex == null) return;
    clock.seek({ lineIndex: clock.lineIndex });
    clock.play();
  };

  const onWordTap = (word: string, line: LibraryLine) => {
    clock.pause();
    const clean = word.replace(/[?!.,]+$/u, '');
    const tok = line.tokens.find(
      (t) => t.text === word || t.text.replace(/[?!.,]+$/u, '') === clean,
    );
    setWordSheet({
      word: clean,
      say: tok?.say,
      meaning_ar: tok?.meaning_ar,
      lemma: tok?.lemma,
    });
  };

  return (
    <div className="relative mx-auto flex h-[100dvh] w-full max-w-[390px] flex-col overflow-hidden bg-[var(--color-v2-stage-paper)] text-[var(--color-v2-stage-ink)]">
      <style>{`
        @keyframes v2-stage-stroke-pulse {
          0%, 100% { opacity: 0.6; }
          50% { opacity: 1; }
        }
        @keyframes v2-stage-chip-flash {
          0% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.08); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
      `}</style>

      {showBack ? (
        <button
          type="button"
          aria-label="back"
          className="absolute start-3 top-3 z-30 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--color-v2-cast-a)] bg-white text-[var(--color-v2-cast-a)]"
          onClick={() => router.back()}
        >
          ‹
        </button>
      ) : null}

      <button
        type="button"
        className="absolute end-3 top-3 z-30 rounded-full bg-white/90 px-2 py-1 font-[family-name:var(--font-v2-arabic)] text-[10px] text-[var(--color-v2-stage-ink-muted)]"
        onClick={() => {
          const next = !showAllMeanings;
          setShowAllMeanings(next);
          try {
            localStorage.setItem(MEANING_PREF_KEY, next ? '1' : '0');
          } catch {
            /* ignore */
          }
        }}
      >
        {showAllMeanings ? 'إخفاء المعنى' : 'اظهر المعنى كله'}
      </button>

      {speakerA ? (
        <SpeakerBlob
          member={speakerA}
          corner="top-end"
          portraitUrl={episode.portraits?.[speakerA.key]}
          highlightSpeaker={clock.highlightSpeaker}
          activeSpeaker={clock.activeSpeaker}
          isShortLine={clock.isShortLine}
          playing={clock.playing}
          reducedMotion={reducedMotion}
          innerTint="a"
        />
      ) : null}

      {speakerB ? (
        <SpeakerBlob
          member={speakerB}
          corner="bottom-start"
          portraitUrl={episode.portraits?.[speakerB.key]}
          highlightSpeaker={clock.highlightSpeaker}
          activeSpeaker={clock.activeSpeaker}
          isShortLine={clock.isShortLine}
          playing={clock.playing}
          reducedMotion={reducedMotion}
          innerTint="b"
        />
      ) : null}

      <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-3 px-5 pb-40 pt-24">
        {thirdVoice ? (
          <div className="rounded-full bg-white px-3 py-1 text-xs text-[var(--color-v2-stage-ink-muted)] shadow-[var(--shadow-v2-soft)]">
            {thirdVoice}
          </div>
        ) : null}

        <StageCaption
          lines={episode.lines}
          cast={episode.cast}
          lineIndex={clock.lineIndex}
          currentTime={clock.currentTime}
          showAllMeanings={showAllMeanings}
          meaningOpen={meaningOpen}
          onToggleMeaning={() => setMeaningOpen(true)}
          onWordTap={onWordTap}
        />

        <StageWaveform
          accent={accent}
          playing={clock.playing}
          progress={
            clock.duration > 0 ? clock.currentTime / clock.duration : 0
          }
          fixture
        />
      </div>

      <div className="absolute inset-x-0 bottom-0 z-20">
        <button
          type="button"
          className="mx-auto mb-1 block font-[family-name:var(--font-v2-arabic)] text-xs text-[var(--color-v2-stage-ink-muted)]"
          onClick={() => setSheetOpen(true)}
        >
          النص كله ⌃
        </button>
        <StagePlayerBar
          clock={clock}
          onRepeatLine={repeatLine}
          volume={volume}
          onVolume={setVolume}
        />
      </div>

      <TranscriptSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        lines={episode.lines}
        cast={episode.cast}
        currentLineIndex={clock.lineIndex}
        showAllMeanings={showAllMeanings}
        onSeekLine={(i) => {
          clock.seek({ lineIndex: i });
          clock.play();
        }}
      />

      <WordSheet
        open={Boolean(wordSheet)}
        onClose={() => setWordSheet(null)}
        word={wordSheet?.word ?? ''}
        say={wordSheet?.say}
        meaning_ar={wordSheet?.meaning_ar}
        lemma={wordSheet?.lemma}
        onAdd={() => setWordSheet(null)}
      />
    </div>
  );
}
