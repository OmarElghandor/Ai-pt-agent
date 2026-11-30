'use client';

import { StagePlayer } from '@/components/v2/library/stage/StagePlayer';
import {
  SENHORIO_CHAMADA_FIXTURE,
  SENHORIO_FIXTURE_DURATION_S,
} from '@/lib/v2/library/fixtures/senhorioChamada';

export function StagePlayerClient() {
  return (
    <StagePlayer
      episode={SENHORIO_CHAMADA_FIXTURE}
      durationS={SENHORIO_FIXTURE_DURATION_S}
      showBack={false}
    />
  );
}
