'use client';

import { useState } from 'react';
import type { LibraryAudioClock } from '@/components/v2/library/player/useLibraryAudioClock';

function fmt(s: number): string {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
}

type Props = {
  clock: LibraryAudioClock;
  rates?: number[];
  onRepeatLine?: () => void;
  volume?: number;
  onVolume?: (v: number) => void;
};

export function StagePlayerBar({
  clock,
  rates = [0.75, 1, 1.25],
  onRepeatLine,
  volume = 1,
  onVolume,
}: Props) {
  const [rateLabel, setRateLabel] = useState('1.0x');
  const progress =
    clock.duration > 0 ? Math.min(1, clock.currentTime / clock.duration) : 0;

  return (
    <div className="relative z-20 mx-3 mb-3 rounded-2xl bg-white px-3 py-3 shadow-[var(--shadow-v2-soft)]">
      <div className="mb-2 flex items-center gap-2 font-[family-name:var(--font-v2-target)] text-xs text-[var(--color-v2-stage-ink-muted)]">
        <span dir="ltr">{fmt(clock.currentTime)}</span>
        <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--color-v2-progress-track)]">
          <div
            className="absolute inset-y-0 start-0 rounded-full bg-[var(--color-v2-cast-a)]"
            style={{ width: `${progress * 100}%` }}
          />
          <input
            type="range"
            min={0}
            max={clock.duration || 1}
            step={0.01}
            value={clock.currentTime}
            aria-label="seek"
            className="absolute inset-0 w-full cursor-pointer opacity-0"
            onChange={(e) => clock.seek(Number(e.target.value))}
          />
        </div>
        <span dir="ltr">{fmt(clock.duration)}</span>
      </div>

      <div className="flex items-center justify-between gap-1">
        <button
          type="button"
          className="rounded-full px-2 py-1 font-[family-name:var(--font-v2-target)] text-xs text-[var(--color-v2-cast-a)]"
          onClick={() => {
            const cur = Number.parseFloat(rateLabel);
            const idx = rates.findIndex((r) => Math.abs(r - cur) < 0.01);
            const next = rates[(idx + 1) % rates.length] ?? 1;
            clock.setRate(next);
            setRateLabel(`${next.toFixed(1)}x`);
          }}
        >
          {rateLabel}
        </button>

        <button
          type="button"
          className="rounded-full px-2 py-1 font-[family-name:var(--font-v2-arabic)] text-xs text-[var(--color-v2-cast-a)]"
          onClick={onRepeatLine}
        >
          كرر الجملة
        </button>

        <button
          type="button"
          aria-label="back 5 seconds"
          className="rounded-full p-2 text-[var(--color-v2-stage-ink)]"
          onClick={() => clock.seek(Math.max(0, clock.currentTime - 5))}
        >
          ↺5
        </button>

        <button
          type="button"
          aria-label={clock.playing ? 'pause' : 'play'}
          className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-v2-cast-a)] text-white"
          onClick={clock.toggle}
        >
          {clock.playing ? '❚❚' : '▶'}
        </button>

        <button
          type="button"
          aria-label="forward 5 seconds"
          className="rounded-full p-2 text-[var(--color-v2-stage-ink)]"
          onClick={() => clock.seek(clock.currentTime + 5)}
        >
          5↻
        </button>

        <label className="flex items-center gap-1 text-xs text-[var(--color-v2-stage-ink-muted)]">
          <span aria-hidden>🔊</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            aria-label="volume"
            className="w-14"
            onChange={(e) => onVolume?.(Number(e.target.value))}
          />
        </label>
      </div>
    </div>
  );
}
