'use client';

type Props = {
  open: boolean;
  onClose: () => void;
  word: string;
  say?: string;
  meaning_ar?: string;
  lemma?: string;
  onAdd?: () => void;
};

export function WordSheet({
  open,
  onClose,
  word,
  say,
  meaning_ar,
  lemma,
  onAdd,
}: Props) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/30">
      <div
        role="dialog"
        aria-label="كلمة"
        className="w-full max-w-[390px] rounded-t-3xl bg-white px-5 py-6 shadow-[var(--shadow-v2-soft)]"
      >
        <div className="mb-4 flex items-start justify-between">
          <button
            type="button"
            className="text-sm text-[var(--color-v2-stage-ink-muted)]"
            onClick={onClose}
          >
            إغلاق
          </button>
          <div className="text-end">
            <p
              dir="ltr"
              className="font-[family-name:var(--font-v2-target)] text-2xl font-bold"
            >
              {word}
            </p>
            {lemma ? (
              <p
                dir="ltr"
                className="text-sm text-[var(--color-v2-stage-ink-muted)]"
              >
                → {lemma}
              </p>
            ) : null}
          </div>
        </div>
        {say ? (
          <p className="mb-2 font-[family-name:var(--font-v2-arabic)] text-[var(--color-v2-cast-a)]">
            {say}
          </p>
        ) : null}
        {meaning_ar ? (
          <p className="mb-4 font-[family-name:var(--font-v2-arabic)] text-lg">
            {meaning_ar}
          </p>
        ) : null}
        <button
          type="button"
          className="w-full rounded-v2-pill bg-[var(--color-v2-cast-a)] py-3 font-[family-name:var(--font-v2-arabic)] text-white"
          onClick={onAdd}
        >
          ضيفها لكروتي
        </button>
      </div>
    </div>
  );
}
