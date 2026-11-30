'use client';

import { StageEpisodeShell } from '@/components/v2/library/stage/StageEpisodeShell';
import type { LibraryEpisodeView } from '@/lib/v2/library/types';

export function LibraryEpisodeClient({
  episode,
  durationS,
}: {
  episode: LibraryEpisodeView;
  durationS: number;
}) {
  return (
    <StageEpisodeShell episode={episode} durationS={durationS} />
  );
}
