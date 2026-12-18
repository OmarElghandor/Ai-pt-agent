import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { listPublishedEpisodes } from '@/lib/v2/library/publish';
import { listProgressForUser } from '@/lib/v2/library/progress';
import { isV2DevAllowed } from '@/lib/v2/flags';
import { SENHORIO_CHAMADA_FIXTURE } from '@/lib/v2/library/fixtures/senhorioChamada';
import { layoutFromFormat, type LibraryFormat } from '@/lib/v2/library/types';
import type { HomeEpisode } from '@/lib/v2/library/homeFilters';

export async function loadLibraryHome(userId: string | null): Promise<{
  episodes: HomeEpisode[];
}> {
  const episodes: HomeEpisode[] = [];
  if (!userId || !mongoConfigured()) {
    return { episodes };
  }

  await connectMongo();
  const [published, progress] = await Promise.all([
    listPublishedEpisodes(),
    listProgressForUser(userId),
  ]);
  const progBy = new Map(progress.map((p) => [p.episode_id, p]));
  for (const e of published) {
    const format =
      ((e as { format?: LibraryFormat }).format as LibraryFormat) ??
      (e.type === 'podcast' ? 'phone_call' : 'situation');
    const layout =
      ((e as { layout?: string }).layout as 'stage' | 'transcript') ??
      layoutFromFormat(format);
    const p = progBy.get(e.slug);
    const images = (e.images ?? {}) as Record<string, { url?: string }>;
    const firstUrl = Object.values(images).find((x) => x?.url)?.url ?? null;
    episodes.push({
      slug: e.slug,
      title_ar: e.title_ar ?? e.slug,
      title_tl: e.title_tl ?? e.slug,
      format,
      layout,
      target_level: e.target_level,
      duration_sec: e.duration_sec ?? null,
      image_url: firstUrl,
      finished: Boolean(p?.finished_at) || (p?.times_finished ?? 0) > 0,
      last_line: p?.last_line ?? 0,
      updated_at: p?.updated_at ?? null,
    });
  }

  if (isV2DevAllowed()) {
    const already = episodes.some(
      (e) => e.slug === SENHORIO_CHAMADA_FIXTURE.slug,
    );
    if (!already) {
      episodes.unshift({
        slug: SENHORIO_CHAMADA_FIXTURE.slug,
        title_ar: SENHORIO_CHAMADA_FIXTURE.title_ar,
        title_tl: SENHORIO_CHAMADA_FIXTURE.title_tl,
        format: SENHORIO_CHAMADA_FIXTURE.format,
        layout: 'stage',
        target_level: SENHORIO_CHAMADA_FIXTURE.target_level,
        duration_sec: Math.round(
          SENHORIO_CHAMADA_FIXTURE.lines.at(-1)!.timing.end,
        ),
        image_url: null,
        finished: false,
        last_line: 0,
        updated_at: null,
      });
    }
  }

  return { episodes };
}
