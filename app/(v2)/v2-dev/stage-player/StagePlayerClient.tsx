'use client';

import { StageEpisodeShell } from '@/components/v2/library/stage/StageEpisodeShell';
import {
  SENHORIO_CHAMADA_FIXTURE,
  SENHORIO_FIXTURE_DURATION_S,
} from '@/lib/v2/library/fixtures/senhorioChamada';

export function StagePlayerClient() {
  return (
    <StageEpisodeShell
      episode={SENHORIO_CHAMADA_FIXTURE}
      durationS={SENHORIO_FIXTURE_DURATION_S}
      nextTitleAr="الصيدلية، وجع ومحتاج دوا بسرعة"
    />
  );
}
