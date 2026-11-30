'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLibraryAudioClock } from '@/components/v2/library/player/useLibraryAudioClock';
import { prefersReducedMotion } from '@/components/v2/convo/paceDelay';
import type { LibraryEpisodeView } from '@/lib/v2/library/types';
import { SpeakerBlob } from './SpeakerBlob';
import { StagePlayerBar } from './StagePlayerBar';

type Props = {
  episode: LibraryEpisodeView;
  /** Optional slot for caption / waveform (LS3). */
  middle?: React.ReactNode;
  durationS: number;
  onEnded?: () => void;
  showBack?: boolean;
};

export function StagePlayer({
  episode,
  middle,
  durationS,
  onEnded,
  showBack = true,
}: Props) {
  const router = useRouter();
  const [reducedMotion, setReducedMotion] = useState(false);
  const [volume, setVolume] = useState(1);
  const [thirdVoice, setThirdVoice] = useState<string | null>(null);

  const lines = useMemo(() => episode.lines, [episode.lines]);
  const clock = useLibraryAudioClock({
    mode: 'fixture',
    lines,
    durationS,
  });

  useEffect(() => {
    setReducedMotion(prefersReducedMotion());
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

  const repeatLine = () => {
    if (clock.lineIndex == null) return;
    clock.seek({ lineIndex: clock.lineIndex });
    clock.play();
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

      <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-5 pb-36 pt-24">
        {thirdVoice ? (
          <div className="mb-3 rounded-full bg-white px-3 py-1 text-xs text-[var(--color-v2-stage-ink-muted)] shadow-[var(--shadow-v2-soft)]">
            {thirdVoice}
          </div>
        ) : null}
        {middle ?? (
          <p
            dir="ltr"
            className="text-center font-[family-name:var(--font-v2-target)] text-xl font-extrabold"
          >
            {clock.lineIndex != null
              ? episode.lines[clock.lineIndex]?.tl
              : '—'}
          </p>
        )}
      </div>

      <div className="absolute inset-x-0 bottom-0 z-20">
        <StagePlayerBar
          clock={clock}
          onRepeatLine={repeatLine}
          volume={volume}
          onVolume={setVolume}
        />
      </div>
    </div>
  );
}

export type { Props as StagePlayerProps };
