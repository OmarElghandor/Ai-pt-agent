'use client';

import { useRef, useState } from 'react';

type Props = {
  text: string;
  lang?: 'pt' | 'ar';
  voice?: string;
  label?: string;
  className?: string;
};

/** Compact play control that posts voice to /api/tts. */
export function ConvoLinePlay({
  text,
  lang = 'pt',
  voice,
  label = 'تشغيل',
  className,
}: Props) {
  const [busy, setBusy] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  async function play() {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      audioRef.current?.pause();
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: trimmed,
          lang,
          ...(voice ? { voice } : {}),
        }),
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;
      await new Promise<void>((resolve) => {
        audio.onended = () => {
          URL.revokeObjectURL(url);
          resolve();
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          resolve();
        };
        void audio.play().catch(() => resolve());
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      aria-label={label}
      disabled={busy}
      onClick={() => void play()}
      className={
        className ??
        'inline-flex size-8 items-center justify-center rounded-full text-v2-primary hover:bg-v2-primary-tint disabled:opacity-40'
      }
    >
      <span className="material-symbols-rounded text-[20px]">
        {busy ? 'hourglass_empty' : 'play_arrow'}
      </span>
    </button>
  );
}
