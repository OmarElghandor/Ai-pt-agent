import { notFound } from 'next/navigation';
import { loadLibraryEpisode } from '@/lib/v2/apiLoaders/libraryEpisode';
import { LibraryEpisodeClient } from './LibraryEpisodeClient';
import { LibraryComingSoon } from './LibraryComingSoon';

type Props = { params: Promise<{ slug: string }> };

export default async function LibraryEpisodePage({ params }: Props) {
  const { slug } = await params;
  const payload = await loadLibraryEpisode(slug);

  if (payload.kind === 'not_found') notFound();

  if (payload.kind === 'ready') {
    return (
      <LibraryEpisodeClient
        episode={payload.episode}
        durationS={payload.duration_s}
      />
    );
  }

  return (
    <LibraryComingSoon titleAr={payload.title_ar} format={payload.format} />
  );
}
