/**
 * Pure highlight rules for stage blobs (14f §3).
 */

export type HighlightMode = 'active' | 'inactive' | 'chipFlash';

export type SpeakerHighlightInput = {
  speakerKey: string;
  highlightSpeaker: string | null;
  activeSpeaker: string | null;
  isShortLine: boolean;
  playing: boolean;
  reducedMotion: boolean;
};

export type SpeakerHighlightStyle = {
  mode: HighlightMode;
  showRing: boolean;
  showStrokes: boolean;
  pulseStrokes: boolean;
  scale: number;
  portraitOpacity: number;
  grayscalePercent: number;
  flashChip: boolean;
  nameChipMuted: boolean;
};

export function resolveSpeakerHighlight(
  input: SpeakerHighlightInput,
): SpeakerHighlightStyle {
  const isHighlight = input.highlightSpeaker === input.speakerKey;
  const isActiveLine = input.activeSpeaker === input.speakerKey;
  const chipFlash =
    input.isShortLine && isActiveLine && input.playing && !isHighlight;

  if (chipFlash) {
    return {
      mode: 'chipFlash',
      showRing: false,
      showStrokes: false,
      pulseStrokes: false,
      scale: 0.97,
      portraitOpacity: 0.55,
      grayscalePercent: 40,
      flashChip: true,
      nameChipMuted: false,
    };
  }

  if (isHighlight) {
    return {
      mode: 'active',
      showRing: true,
      showStrokes: true,
      pulseStrokes: input.playing && !input.reducedMotion,
      scale: input.reducedMotion ? 1 : 1,
      portraitOpacity: 1,
      grayscalePercent: 0,
      flashChip: false,
      nameChipMuted: false,
    };
  }

  return {
    mode: 'inactive',
    showRing: false,
    showStrokes: false,
    pulseStrokes: false,
    scale: 0.97,
    portraitOpacity: 0.55,
    grayscalePercent: 40,
    flashChip: false,
    nameChipMuted: true,
  };
}

/** Active non-short lines scale from 0.97 → 1 when motion is allowed. */
export function activeScale(reducedMotion: boolean, justActivated: boolean): number {
  if (reducedMotion) return 1;
  return justActivated ? 1 : 0.97;
}
