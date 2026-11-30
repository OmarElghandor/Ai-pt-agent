const FORMAT_AR: Record<string, string> = {
  phone_call: 'مكالمة',
  chat: 'دردشة',
  situation: 'موقف',
  gym: 'في الجيم',
  queue: 'في الطابور',
  radio: 'راديو',
  class: 'المدرّس بيشرح',
  story: 'قصة',
  podcast: 'بودكاست',
};

export function LibraryComingSoon({
  titleAr,
  format,
}: {
  titleAr: string;
  format: string;
}) {
  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-[390px] flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
        {FORMAT_AR[format] ?? format}
      </p>
      <h1 className="font-[family-name:var(--font-v2-display-ar)] text-2xl text-v2-ink">
        {titleAr}
      </h1>
      <p className="font-[family-name:var(--font-v2-arabic)] text-v2-ink-muted">
        قريبًا
      </p>
    </main>
  );
}
