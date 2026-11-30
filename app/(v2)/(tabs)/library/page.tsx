import Link from 'next/link';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { listPublishedEpisodes } from '@/lib/v2/library/publish';
import { isV2DevAllowed } from '@/lib/v2/flags';
import { SENHORIO_CHAMADA_FIXTURE } from '@/lib/v2/library/fixtures/senhorioChamada';

export default async function LibraryPage() {
  const user = await getCurrentV2User();
  let episodes: {
    slug: string;
    title_ar?: string | null;
    title_tl?: string | null;
    type?: string;
    format?: string | null;
    target_level?: number;
  }[] = [];

  if (user && mongoConfigured()) {
    await connectMongo();
    const published = await listPublishedEpisodes();
    episodes = published.map((e) => ({
      slug: e.slug,
      title_ar: e.title_ar,
      title_tl: e.title_tl,
      type: e.type,
      format: (e as { format?: string }).format ?? null,
      target_level: e.target_level,
    }));
  }

  const showFixture = isV2DevAllowed();

  return (
    <main className="flex flex-1 flex-col gap-4">
      <h1 className="font-[family-name:var(--font-v2-display-ar)] text-3xl text-v2-ink">
        المكتبة
      </h1>
      <p className="font-[family-name:var(--font-v2-arabic)] text-v2-ink-muted">
        قصص ومكالمات وبودكاست من الحياة الحقيقية
      </p>

      {showFixture ? (
        <Link
          href={`/library/${SENHORIO_CHAMADA_FIXTURE.slug}`}
          className="rounded-v2-card bg-v2-card px-4 py-3 shadow-[var(--shadow-v2-soft)]"
        >
          <p className="font-[family-name:var(--font-v2-arabic)] font-semibold text-v2-ink">
            {SENHORIO_CHAMADA_FIXTURE.title_ar}
            <span className="ms-2 text-xs text-v2-ink-muted">(fixture)</span>
          </p>
          <p
            dir="ltr"
            className="mt-0.5 font-[family-name:var(--font-v2-target)] text-sm text-v2-ink-muted"
          >
            {SENHORIO_CHAMADA_FIXTURE.title_tl}
          </p>
        </Link>
      ) : null}

      <ul className="flex flex-col gap-2">
        {episodes.map((ep) => (
          <li key={ep.slug}>
            <Link
              href={`/library/${ep.slug}`}
              className="block rounded-v2-card bg-v2-card px-4 py-3 font-[family-name:var(--font-v2-arabic)] shadow-[var(--shadow-v2-soft)]"
            >
              <span className="font-semibold text-v2-ink">
                {ep.title_ar ?? ep.slug}
              </span>
              {ep.title_tl ? (
                <p
                  dir="ltr"
                  className="mt-0.5 font-[family-name:var(--font-v2-target)] text-sm text-v2-ink-muted"
                >
                  {ep.title_tl}
                </p>
              ) : null}
            </Link>
          </li>
        ))}
        {!episodes.length && !showFixture ? (
          <li className="font-[family-name:var(--font-v2-arabic)] text-v2-ink-muted">
            مفيش حلقات منشورة لسه.
          </li>
        ) : null}
      </ul>
    </main>
  );
}
