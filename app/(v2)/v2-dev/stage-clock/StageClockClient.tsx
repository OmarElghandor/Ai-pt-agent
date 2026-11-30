'use client';

import { useMemo } from 'react';
import { useLibraryAudioClock } from '@/components/v2/library/player/useLibraryAudioClock';
import {
  SENHORIO_CHAMADA_FIXTURE,
  SENHORIO_FIXTURE_DURATION_S,
} from '@/lib/v2/library/fixtures/senhorioChamada';

export function StageClockClient() {
  const episode = SENHORIO_CHAMADA_FIXTURE;
  const lines = useMemo(() => episode.lines, [episode.lines]);
  const clock = useLibraryAudioClock({
    mode: 'fixture',
    lines,
    durationS: SENHORIO_FIXTURE_DURATION_S,
  });

  const line =
    clock.lineIndex != null ? episode.lines[clock.lineIndex] : null;
  const token =
    line && clock.tokenIndex != null
      ? line.tokens[clock.tokenIndex]
      : null;
  const cast = episode.cast.find((c) => c.key === clock.activeSpeaker);

  return (
    <main className="mx-auto flex min-h-0 w-full max-w-[390px] flex-1 flex-col gap-4 bg-[var(--color-v2-stage-paper)] px-4 py-6 text-[var(--color-v2-stage-ink)]">
      <header className="space-y-1">
        <h1 className="font-[family-name:var(--font-v2-display-ar)] text-2xl">
          stage-clock
        </h1>
        <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-[var(--color-v2-stage-ink-muted)]">
          LS1 · fixture timer · {episode.slug}
        </p>
      </header>

      <dl className="space-y-2 rounded-v2-card bg-v2-card p-4 text-sm shadow-[var(--shadow-v2-soft)]">
        <div className="flex justify-between gap-2">
          <dt className="text-[var(--color-v2-stage-ink-muted)]">time</dt>
          <dd dir="ltr" className="font-[family-name:var(--font-v2-target)]">
            {clock.currentTime.toFixed(2)}s / {clock.duration.toFixed(2)}s
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-[var(--color-v2-stage-ink-muted)]">line</dt>
          <dd dir="ltr" className="font-[family-name:var(--font-v2-target)]">
            {clock.lineIndex ?? '—'} · {line?.tl ?? '—'}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-[var(--color-v2-stage-ink-muted)]">word</dt>
          <dd dir="ltr" className="font-[family-name:var(--font-v2-target)]">
            {token?.text ?? '—'}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-[var(--color-v2-stage-ink-muted)]">speaker</dt>
          <dd
            style={{ color: cast?.accent }}
            className="font-[family-name:var(--font-v2-target)]"
          >
            {clock.activeSpeaker ?? '—'}
            {clock.isShortLine ? ' (short)' : ''}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-[var(--color-v2-stage-ink-muted)]">highlight</dt>
          <dd className="font-[family-name:var(--font-v2-target)]" dir="ltr">
            {clock.highlightSpeaker ?? '—'}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-[var(--color-v2-stage-ink-muted)]">state</dt>
          <dd>{clock.playing ? 'playing' : 'paused'}</dd>
        </div>
      </dl>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="rounded-v2-pill bg-[var(--color-v2-cast-a)] px-4 py-2 text-sm text-white"
          onClick={clock.toggle}
        >
          {clock.playing ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          className="rounded-v2-pill border border-v2-line px-4 py-2 text-sm"
          onClick={() => clock.seek(Math.max(0, clock.currentTime - 5))}
        >
          −5s
        </button>
        <button
          type="button"
          className="rounded-v2-pill border border-v2-line px-4 py-2 text-sm"
          onClick={() => clock.seek(clock.currentTime + 5)}
        >
          +5s
        </button>
        <button
          type="button"
          className="rounded-v2-pill border border-v2-line px-4 py-2 text-sm"
          onClick={() => clock.seek({ lineIndex: 2 })}
        >
          Seek hook
        </button>
      </div>
    </main>
  );
}
