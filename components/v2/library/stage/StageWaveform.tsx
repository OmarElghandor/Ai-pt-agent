'use client';

import { useEffect, useState } from 'react';

type Props = {
  accent: string;
  playing: boolean;
  progress: number;
  /** Fixture mode: animated bars without Web Audio. */
  fixture?: boolean;
  barCount?: number;
};

export function StageWaveform({
  accent,
  playing,
  progress,
  fixture = true,
  barCount = 24,
}: Props) {
  const [levels, setLevels] = useState(() =>
    Array.from({ length: barCount }, () => 0.25),
  );

  useEffect(() => {
    if (!fixture || !playing) return;
    const id = window.setInterval(() => {
      setLevels(
        Array.from({ length: barCount }, () => 0.2 + Math.random() * 0.8),
      );
    }, 120);
    return () => window.clearInterval(id);
  }, [fixture, playing, barCount]);

  const playedThrough = Math.floor(progress * barCount);

  return (
    <div
      className="flex h-8 w-full max-w-[16rem] items-end justify-center gap-0.5"
      aria-hidden
    >
      {levels.map((lvl, i) => {
        const played = i <= playedThrough;
        return (
          <div
            key={i}
            className="w-1 rounded-full"
            style={{
              height: `${Math.max(12, lvl * 100)}%`,
              backgroundColor: accent,
              opacity: played ? 1 : 0.25,
            }}
          />
        );
      })}
    </div>
  );
}
