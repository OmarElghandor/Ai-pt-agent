'use client';

import type { LibraryCastMember } from '@/lib/v2/library/types';
import {
  resolveSpeakerHighlight,
  type SpeakerHighlightStyle,
} from '@/lib/v2/library/player/speakerHighlight';

export type SpeakerBlobCorner = 'top-end' | 'bottom-start';

type Props = {
  member: LibraryCastMember;
  corner: SpeakerBlobCorner;
  portraitUrl?: string | null;
  highlightSpeaker: string | null;
  activeSpeaker: string | null;
  isShortLine: boolean;
  playing: boolean;
  reducedMotion: boolean;
  innerTint: 'a' | 'b';
};

export function speakerBlobTestId(
  key: string,
  style: SpeakerHighlightStyle,
): string {
  return `blob-${key}-${style.mode}`;
}

export function SpeakerBlob({
  member,
  corner,
  portraitUrl,
  highlightSpeaker,
  activeSpeaker,
  isShortLine,
  playing,
  reducedMotion,
  innerTint,
}: Props) {
  const style = resolveSpeakerHighlight({
    speakerKey: member.key,
    highlightSpeaker,
    activeSpeaker,
    isShortLine,
    playing,
    reducedMotion,
  });

  const outerPos =
    corner === 'top-end'
      ? 'top-[-44px] end-[-48px]'
      : 'bottom-[-40px] start-[-48px]';
  const innerPos =
    corner === 'top-end'
      ? 'top-[-29px] end-[-33px]'
      : 'bottom-[-28px] start-[-33px]';

  const ring =
    style.showRing
      ? {
          boxShadow: `0 0 0 3px ${member.accent}, 0 0 0 11px color-mix(in srgb, ${member.accent} 15%, transparent)`,
        }
      : undefined;

  const filter = `opacity(${style.portraitOpacity}) grayscale(${style.grayscalePercent}%)`;
  const transform = `scale(${style.scale})`;
  const transition = reducedMotion
    ? undefined
    : 'transform 200ms ease-out, filter 200ms ease-out';

  const initial = (member.name_tl || member.key).slice(0, 1).toUpperCase();

  return (
    <div
      data-testid={speakerBlobTestId(member.key, style)}
      className={`pointer-events-none absolute z-[1] ${outerPos}`}
      aria-hidden
    >
      <div
        className="absolute h-[246px] w-[246px] rounded-[46%_54%_38%_62%/58%_44%_56%_42%] bg-[var(--color-v2-blob-outer)]"
        style={{ position: 'relative' }}
      />
      <div
        className={`absolute h-[214px] w-[214px] overflow-hidden rounded-[42%_58%_48%_52%/54%_46%_54%_46%] ${
          innerTint === 'a'
            ? 'bg-[var(--color-v2-blob-inner-a)]'
            : 'bg-[var(--color-v2-blob-inner-b)]'
        } ${innerPos}`}
        style={{ ...ring, transition }}
      >
        <div
          className="flex h-full w-full items-center justify-center"
          style={{ filter, transform, transition }}
        >
          {portraitUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={portraitUrl}
              alt=""
              className="h-full w-full object-cover object-top"
            />
          ) : (
            <span
              className="font-[family-name:var(--font-v2-display-latin)] text-5xl font-bold"
              style={{ color: member.accent }}
            >
              {initial}
            </span>
          )}
        </div>
      </div>

      {style.showStrokes ? (
        <div
          className={`absolute z-[3] ${
            corner === 'top-end' ? 'top-[40px] start-[-8px]' : 'bottom-[50px] end-[-8px]'
          }`}
          style={{
            color: member.accent,
            animation:
              style.pulseStrokes
                ? 'v2-stage-stroke-pulse 900ms ease-in-out infinite'
                : undefined,
            opacity: style.pulseStrokes ? undefined : 0.85,
          }}
        >
          <svg width="28" height="36" viewBox="0 0 28 36" fill="none">
            <path
              d="M4 8c6 2 10 8 8 14M12 4c6 4 10 10 8 18M20 10c4 4 6 10 4 14"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </div>
      ) : null}

      <div
        data-testid={`chip-${member.key}${style.flashChip ? '-flash' : ''}`}
        className={`absolute z-[4] rounded-full px-2.5 py-1 text-xs font-semibold ${
          corner === 'top-end' ? 'bottom-8 start-4' : 'top-10 end-6'
        } ${
          style.nameChipMuted && !style.flashChip
            ? 'bg-white text-[var(--color-v2-stage-ink-muted)]'
            : 'text-white'
        }`}
        style={
          style.nameChipMuted && !style.flashChip
            ? undefined
            : {
                backgroundColor: member.accent,
                animation: style.flashChip
                  ? 'v2-stage-chip-flash 400ms ease-out'
                  : undefined,
              }
        }
      >
        {member.name_tl}
      </div>
    </div>
  );
}
