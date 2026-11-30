import { notFound } from 'next/navigation';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2LibraryEpisodeModel } from '@/lib/v2/mongo/libraryModels';
import { LIBRARY_LANG, layoutFromFormat, type LibraryFormat } from '@/lib/v2/library/types';
import { SENHORIO_CHAMADA_FIXTURE } from '@/lib/v2/library/fixtures/senhorioChamada';
import { isV2DevAllowed } from '@/lib/v2/flags';
import { LibraryEpisodeClient } from './LibraryEpisodeClient';
import { LibraryComingSoon } from './LibraryComingSoon';

type Props = { params: Promise<{ slug: string }> };

export default async function LibraryEpisodePage({ params }: Props) {
  const { slug } = await params;

  if (slug === SENHORIO_CHAMADA_FIXTURE.slug) {
    if (!isV2DevAllowed()) notFound();
    return (
      <LibraryEpisodeClient
        episode={SENHORIO_CHAMADA_FIXTURE}
        durationS={
          SENHORIO_CHAMADA_FIXTURE.lines[
            SENHORIO_CHAMADA_FIXTURE.lines.length - 1
          ]!.timing.end
        }
      />
    );
  }

  if (!mongoConfigured()) notFound();
  await connectMongo();
  const doc = await V2LibraryEpisodeModel()
    .findOne({ target_lang: LIBRARY_LANG, slug, status: 'published' })
    .sort({ version: -1 })
    .lean();
  if (!doc) notFound();

  const format = (doc as { format?: LibraryFormat }).format;
  const layout =
    (doc as { layout?: string }).layout ??
    (format ? layoutFromFormat(format) : 'transcript');

  if (layout === 'stage' && format) {
    // Real published stage episodes need mapped view; until audio+timings land,
    // show coming soon unless lines already carry timings.
    const lines = (doc.lines ?? []) as {
      tl?: string;
      ar?: string;
      speaker?: string;
      timing?: { start: number; end: number };
      tokens?: unknown[];
    }[];
    const ready = lines.every((l) => l.timing && Array.isArray(l.tokens));
    if (!ready) {
      return (
        <LibraryComingSoon
          titleAr={doc.title_ar ?? slug}
          format={format}
        />
      );
    }
  }

  if (layout !== 'stage') {
    return (
      <LibraryComingSoon
        titleAr={doc.title_ar ?? slug}
        format={format ?? doc.type}
      />
    );
  }

  return (
    <LibraryComingSoon
      titleAr={doc.title_ar ?? slug}
      format={format ?? 'phone_call'}
    />
  );
}
