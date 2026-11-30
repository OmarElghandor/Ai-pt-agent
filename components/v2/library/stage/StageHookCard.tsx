'use client';

import type { LibraryEpisodeView } from '@/lib/v2/library/types';

const FORMAT_AR: Record<string, string> = {
  phone_call: 'مكالمة',
  chat: 'دردشة',
  situation: 'موقف',
  gym: 'في الجيم',
  queue: 'في الطابور',
  radio: 'راديو',
  class: 'المدرّس بيشرح',
};

const LEVEL_AR = [
  '',
  'سهل جداً',
  'سهل',
  'متوسط',
  'أصعب شوية',
  'صعب',
];

type Props = {
  episode: LibraryEpisodeView;
  onPlay: () => void;
};

export function StageHookCard({ episode, onPlay }: Props) {
  const hook = episode.lines[episode.hook_line];
  const a = episode.cast[0];
  const b = episode.cast[1];
  const formatLabel = FORMAT_AR[episode.format] ?? episode.format;
  const levelLabel = LEVEL_AR[episode.target_level] ?? '';
  const typeTag = episode.type === 'podcast' ? 'PODCAST' : 'STORY';

  return (
    <div className="relative mx-auto flex h-[100dvh] w-full max-w-[390px] flex-col overflow-hidden bg-[var(--color-v2-stage-paper)] px-5 pb-10 pt-8 text-[var(--color-v2-stage-ink)]">
      <div className="flex items-center gap-2">
        <span className="rounded-full bg-[var(--color-v2-blob-inner-a)] px-3 py-1 font-[family-name:var(--font-v2-arabic)] text-xs text-[var(--color-v2-cast-a)]">
          {formatLabel}
          {levelLabel ? ` · ${levelLabel}` : ''}
        </span>
        <span className="rounded-full border border-v2-line px-2 py-0.5 font-[family-name:var(--font-v2-target)] text-[10px] tracking-wide text-[var(--color-v2-stage-ink-muted)]">
          {typeTag}
          {episode.format === 'phone_call' ? ' · مكالمة' : ''}
        </span>
      </div>

      <div className="relative mt-8 flex flex-1 flex-col items-center justify-center">
        {a ? (
          <div className="absolute end-[-20px] top-0 h-40 w-40 rounded-[46%_54%_38%_62%/58%_44%_56%_42%] bg-[var(--color-v2-blob-outer)]">
            <div className="absolute inset-3 flex items-center justify-center rounded-[42%_58%_48%_52%/54%_46%_54%_46%] bg-[var(--color-v2-blob-inner-a)] text-3xl font-bold"
              style={{ color: a.accent }}
            >
              {a.name_tl.slice(0, 1)}
            </div>
          </div>
        ) : null}
        {b ? (
          <div className="absolute bottom-8 start-[-20px] h-36 w-36 rounded-[46%_54%_38%_62%/58%_44%_56%_42%] bg-[var(--color-v2-blob-outer)]">
            <div className="absolute inset-3 flex items-center justify-center rounded-[42%_58%_48%_52%/54%_46%_54%_46%] bg-[var(--color-v2-blob-inner-b)] text-3xl font-bold"
              style={{ color: b.accent }}
            >
              {b.name_tl.slice(0, 1)}
            </div>
          </div>
        ) : null}

        <div className="relative z-10 max-w-[18rem] text-center">
          {hook ? (
            <>
              <p
                dir="ltr"
                className="font-[family-name:var(--font-v2-target)] text-2xl font-extrabold leading-snug"
              >
                {hook.tl}
              </p>
              <p className="mt-2 font-[family-name:var(--font-v2-arabic)] text-base text-[var(--color-v2-stage-ink-muted)]">
                {hook.ar}
              </p>
            </>
          ) : null}
        </div>
      </div>

      <button
        type="button"
        className="relative z-10 mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[var(--color-v2-cast-a)] text-2xl text-white shadow-[var(--shadow-v2-soft)]"
        aria-label="play"
        onClick={onPlay}
      >
        ▶
      </button>
    </div>
  );
}
