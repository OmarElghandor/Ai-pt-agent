'use client';

import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '@/components/v2/convo/paceDelay';
import { getChatTtsAnalyser } from './ttsPlayback';

export type VoiceOrbMode = 'idle' | 'speaking' | 'listening' | 'thinking';

type Props = {
  mode: VoiceOrbMode;
  /** Mic MediaStream while listening — drives analyser bars. */
  micStream?: MediaStream | null;
  /** Brief stage-complete badge over the orb. */
  stageBadge?: number | null;
};

function averageLevel(data: Uint8Array): number {
  if (data.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < data.length; i++) sum += data[i]!;
  return sum / data.length / 255;
}

export function VoiceOrb({ mode, micStream = null, stageBadge = null }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const rafRef = useRef(0);

  useEffect(() => {
    if (mode !== 'listening' || !micStream) {
      micSourceRef.current?.disconnect();
      micSourceRef.current = null;
      if (micCtxRef.current) {
        void micCtxRef.current.close().catch(() => undefined);
        micCtxRef.current = null;
      }
      micAnalyserRef.current = null;
      return;
    }
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.75;
      const source = ctx.createMediaStreamSource(micStream);
      source.connect(analyser);
      micCtxRef.current = ctx;
      micAnalyserRef.current = analyser;
      micSourceRef.current = source;
      void ctx.resume();
    } catch {
      /* ignore */
    }
    return () => {
      micSourceRef.current?.disconnect();
      micSourceRef.current = null;
      if (micCtxRef.current) {
        void micCtxRef.current.close().catch(() => undefined);
        micCtxRef.current = null;
      }
      micAnalyserRef.current = null;
    };
  }, [mode, micStream]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) return;
    const reduce = prefersReducedMotion();

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx2d.clearRect(0, 0, w, h);

      let level = 0.15;
      let bins: Uint8Array | null = null;

      if (!reduce) {
        if (mode === 'speaking') {
          const a = getChatTtsAnalyser();
          if (a) {
            const buf = new Uint8Array(a.frequencyBinCount);
            // TS DOM lib vs Uint8Array generic mismatch
            a.getByteFrequencyData(buf as unknown as Uint8Array<ArrayBuffer>);
            bins = buf;
            level = Math.max(0.12, averageLevel(bins));
          }
        } else if (mode === 'listening' && micAnalyserRef.current) {
          const a = micAnalyserRef.current;
          const buf = new Uint8Array(a.frequencyBinCount);
          a.getByteFrequencyData(buf as unknown as Uint8Array<ArrayBuffer>);
          bins = buf;
          level = Math.max(0.12, averageLevel(bins));
        } else if (mode === 'thinking') {
          level = 0.2 + 0.08 * Math.sin(Date.now() / 500);
        }
      }

      const barCount = 7;
      const gap = 5;
      const barW = 5;
      const totalW = barCount * barW + (barCount - 1) * gap;
      const startX = (w - totalW) / 2;
      const midY = h / 2;

      for (let i = 0; i < barCount; i++) {
        let amp = level;
        if (bins) {
          const idx = Math.floor(((i + 1) / (barCount + 1)) * bins.length);
          amp = Math.max(0.12, (bins[idx] ?? 0) / 255);
        } else if (mode === 'thinking' && !reduce) {
          amp = 0.18 + 0.12 * Math.sin(Date.now() / 420 + i * 0.7);
        } else if (mode === 'idle' || reduce) {
          amp = 0.22;
        }
        const barH = Math.max(8, amp * (h * 0.72));
        const x = startX + i * (barW + gap);
        const y = midY - barH / 2;
        ctx2d.fillStyle = 'rgba(255,255,255,0.92)';
        ctx2d.fillRect(x, y, barW, barH);
      }

      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafRef.current);
  }, [mode]);

  const showPulse = mode === 'listening' && !prefersReducedMotion();
  const breathe = mode === 'thinking' && !prefersReducedMotion();

  return (
    <div className="relative flex flex-col items-center justify-center py-2">
      {stageBadge != null ? (
        <div
          dir="rtl"
          className="ft-stage-badge-in absolute -top-1 z-10 flex items-center gap-1.5 rounded-full border border-[var(--ft-sage)]/40 bg-white px-3 py-1.5 shadow-[var(--ft-shadow-soft)]"
        >
          <span className="material-symbols-rounded text-[16px] text-[var(--ft-sage)]">
            verified
          </span>
          <span className="font-[family-name:var(--font-ft-ar)] text-[12px] font-semibold text-[var(--ft-ink)]">
            خلصت المرحلة {stageBadge}
          </span>
        </div>
      ) : null}

      <div className="relative flex h-40 w-40 items-center justify-center">
        {showPulse ? (
          <div
            className="ft-orb-pulse-ring absolute h-40 w-40 rounded-full border-2 border-[var(--ft-sage)]/40"
            aria-hidden
          />
        ) : null}
        {breathe ? (
          <div
            className="ft-orb-breathe absolute h-44 w-44 rounded-full bg-[var(--ft-mist)]"
            aria-hidden
          />
        ) : null}
        <div
          className={[
            'relative flex h-32 w-32 items-center justify-center rounded-full shadow-[var(--ft-shadow-mic)]',
            'bg-gradient-to-br from-[var(--ft-sage)] via-[var(--ft-sage-dark)] to-[var(--ft-moss)]',
            breathe ? 'ft-orb-breathe' : '',
          ].join(' ')}
        >
          <canvas
            ref={canvasRef}
            width={96}
            height={64}
            className="h-16 w-24"
            aria-hidden
          />
        </div>
      </div>

      {mode === 'thinking' ? (
        <div className="mt-2 flex items-center gap-1.5" aria-label="بتفكر">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="ft-think-dot h-1.5 w-1.5 rounded-full bg-[var(--ft-sage)]"
              style={{ animationDelay: `${i * 0.18}s` }}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
