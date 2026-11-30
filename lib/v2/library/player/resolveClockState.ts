/**
 * Pure clock resolver for library players (14f LS1).
 * Format-agnostic: stage and future transcript player share this.
 */

export type ClockLine = {
  speaker: string;
  timing: { start: number; end: number };
  backchannel?: boolean;
  tokens?: { text: string; start: number; end: number }[];
};

export type ClockState = {
  lineIndex: number | null;
  tokenIndex: number | null;
  activeSpeaker: string | null;
  isShortLine: boolean;
  /** Speaker whose highlight should show (null while short-line flash-only). */
  highlightSpeaker: string | null;
};

const SHORT_LINE_MS = 0.5;

/**
 * Active line = last line whose start <= t (handles overlaps / cut lines).
 * Short line = backchannel OR duration < 500ms.
 */
export function resolveClockState(
  t: number,
  lines: ClockLine[],
  opts?: { paused?: boolean; lastHighlightSpeaker?: string | null },
): ClockState {
  if (!lines.length || t < 0) {
    return {
      lineIndex: null,
      tokenIndex: null,
      activeSpeaker: null,
      isShortLine: false,
      highlightSpeaker: opts?.paused
        ? (opts.lastHighlightSpeaker ?? null)
        : null,
    };
  }

  let lineIndex: number | null = null;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.timing.start <= t) lineIndex = i;
    else break;
  }

  // Past the last line end with no further starts: stay on last if still in range,
  // otherwise clear when well past end.
  if (lineIndex == null) {
    return {
      lineIndex: null,
      tokenIndex: null,
      activeSpeaker: null,
      isShortLine: false,
      highlightSpeaker: opts?.paused
        ? (opts.lastHighlightSpeaker ?? null)
        : null,
    };
  }

  const line = lines[lineIndex]!;
  const duration = line.timing.end - line.timing.start;
  const isShortLine = Boolean(line.backchannel) || duration < SHORT_LINE_MS;
  const activeSpeaker = line.speaker;

  let tokenIndex: number | null = null;
  const tokens = line.tokens ?? [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i]!.start <= t) tokenIndex = i;
    else break;
  }

  let highlightSpeaker: string | null;
  if (opts?.paused) {
    highlightSpeaker =
      opts.lastHighlightSpeaker ?? (isShortLine ? null : activeSpeaker);
  } else if (isShortLine) {
    // Short lines do not swap the full highlight; UI flashes the chip only.
    highlightSpeaker = opts?.lastHighlightSpeaker ?? null;
  } else {
    highlightSpeaker = activeSpeaker;
  }

  return {
    lineIndex,
    tokenIndex,
    activeSpeaker,
    isShortLine,
    highlightSpeaker,
  };
}

export function findLineIndexAtTime(t: number, lines: ClockLine[]): number {
  let idx = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.timing.start <= t) idx = i;
    else break;
  }
  return idx;
}
