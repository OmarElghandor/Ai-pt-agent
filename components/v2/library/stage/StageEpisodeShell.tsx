'use client';

import { useState } from 'react';
import type { LibraryEpisodeView } from '@/lib/v2/library/types';
import { StageHookCard } from './StageHookCard';
import { StagePlayer } from './StagePlayer';
import { StageEndScreen } from './StageEndScreen';

type Phase = 'hook' | 'playing' | 'end';

type Props = {
  episode: LibraryEpisodeView;
  durationS: number;
  nextTitleAr?: string;
  onNext?: () => void;
};

async function reportProgress(
  episodeId: string,
  patch: { last_line?: number; finished?: boolean },
) {
  try {
    await fetch('/api/v2/library/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ episode_id: episodeId, ...patch }),
    });
  } catch {
    /* ignore offline */
  }
}

export function StageEpisodeShell({
  episode,
  durationS,
  nextTitleAr,
  onNext,
}: Props) {
  const [phase, setPhase] = useState<Phase>('hook');

  if (phase === 'hook') {
    return (
      <StageHookCard episode={episode} onPlay={() => setPhase('playing')} />
    );
  }

  if (phase === 'end') {
    return (
      <StageEndScreen
        episode={episode}
        nextTitleAr={nextTitleAr}
        onReplay={() => setPhase('playing')}
        onNext={onNext}
      />
    );
  }

  return (
    <StagePlayer
      episode={episode}
      durationS={durationS}
      onEnded={() => {
        void reportProgress(episode.slug, {
          last_line: episode.lines.length - 1,
          finished: true,
        });
        setPhase('end');
      }}
      showBack
    />
  );
}
