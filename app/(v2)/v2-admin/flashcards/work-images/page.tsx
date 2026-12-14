'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Soft-deprecated: work-deck scene images now live on levels-images
 * (server batch scope «work», scene.* keys).
 */
export default function WorkDeckImagesAdminPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/v2-admin/flashcards/levels-images');
  }, [router]);

  return (
    <main className="mx-auto max-w-lg space-y-4 p-6" dir="rtl">
      <h1 className="font-[family-name:var(--font-v2-arabic)] text-xl font-bold text-v2-ink">
        صور كروت الشغل
      </h1>
      <p className="text-sm text-v2-ink-muted">
        التوليد اتنقل لمكتبة صور المستويات — زر «ولّد كل صور الشغل» بنفس طابور
        السيرفر ومفاتيح scene.&lt;concept&gt;.
      </p>
      <Link
        href="/v2-admin/flashcards/levels-images"
        className="inline-flex min-h-11 items-center justify-center rounded-xl bg-v2-primary px-4 text-sm font-semibold text-white"
      >
        روح لمكتبة الصور
      </Link>
    </main>
  );
}
