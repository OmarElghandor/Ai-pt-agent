'use client';

import { use } from 'react';
import LibraryEpisodeSimpleAdmin from '@/components/v2/admin/LibraryEpisodeSimpleAdmin';
import LibrarySubNav from '@/components/v2/admin/LibrarySubNav';

export default function LibraryEpisodePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = use(params);
  return (
    <main
      dir="rtl"
      className="flex w-full flex-1 flex-col gap-4 overflow-y-auto pb-12 font-[family-name:var(--font-v2-arabic)]"
    >
      <LibrarySubNav />
      <LibraryEpisodeSimpleAdmin slug={slug} />
    </main>
  );
}
