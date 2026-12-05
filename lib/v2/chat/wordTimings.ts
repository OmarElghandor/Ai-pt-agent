/**
 * Word-level reveal timings for chat TTS.
 * PT: Azure WordBoundary offsets (server). EG: proportional to character length.
 */

export type WordTiming = {
  /** Display token including leading whitespace / punctuation as attached. */
  text: string;
  /** Start offset in ms relative to the (possibly trimmed) audio buffer. */
  offsetMs: number;
  /** Duration in ms (may be 0 for last word / punctuation). */
  durationMs: number;
};

export type AzureWordBoundary = {
  text: string;
  /** Offset from start of original (untrimmed) audio, ms. */
  offsetMs: number;
  durationMs: number;
  /** Character offset into the synthesized text (optional). */
  textOffset?: number;
};

/** Split span text into display words (whitespace-separated, keep punctuation on words). */
export function splitDisplayWords(text: string): string[] {
  if (!text) return [];
  const parts = text.match(/\S+\s*/g);
  return parts ?? [text];
}

/**
 * Estimate word timings for OmniTTS (EG) from clip duration.
 * Allocates time proportional to character length (excluding whitespace).
 */
export function estimateWordTimingsFromDuration(
  text: string,
  durationMs: number,
): WordTiming[] {
  const words = splitDisplayWords(text);
  if (words.length === 0) return [];
  if (durationMs <= 0) {
    return words.map((w, i) => ({
      text: w,
      offsetMs: 0,
      durationMs: i === words.length - 1 ? 0 : 0,
    }));
  }

  const weights = words.map((w) => {
    const chars = w.replace(/\s/g, '').length;
    return Math.max(1, chars);
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let cursor = 0;
  return words.map((w, i) => {
    const share = (weights[i]! / total) * durationMs;
    const offsetMs = cursor;
    cursor += share;
    return {
      text: w,
      offsetMs,
      durationMs: share,
    };
  });
}

/**
 * Map Azure WordBoundary events onto display words of the span text.
 * Falls back to proportional estimate when boundaries are missing / mismatched.
 */
export function mapAzureBoundariesToDisplayWords(
  displayText: string,
  boundaries: AzureWordBoundary[],
  durationMs: number,
  leadingTrimMs = 0,
): WordTiming[] {
  const words = splitDisplayWords(displayText);
  if (words.length === 0) return [];

  if (!boundaries.length) {
    return estimateWordTimingsFromDuration(displayText, durationMs);
  }

  const adjusted = boundaries.map((b) => ({
    ...b,
    offsetMs: Math.max(0, b.offsetMs - leadingTrimMs),
  }));

  // Prefer 1:1 when counts match.
  if (adjusted.length === words.length) {
    return words.map((text, i) => {
      const b = adjusted[i]!;
      const next = adjusted[i + 1];
      const wordDurationMs =
        b.durationMs > 0
          ? b.durationMs
          : next
            ? Math.max(0, next.offsetMs - b.offsetMs)
            : Math.max(0, durationMs - b.offsetMs);
      return { text, offsetMs: b.offsetMs, durationMs: wordDurationMs };
    });
  }

  // Otherwise align by walking display words and consuming boundary text.
  const out: WordTiming[] = [];
  let bi = 0;
  for (let wi = 0; wi < words.length; wi++) {
    const word = words[wi]!;
    const bare = word.replace(/\s/g, '');
    const b = adjusted[bi];
    if (!b) {
      const prev = out[out.length - 1];
      const offsetMs = prev ? prev.offsetMs + prev.durationMs : 0;
      out.push({
        text: word,
        offsetMs,
        durationMs: Math.max(40, bare.length * 40),
      });
      continue;
    }
    const next = adjusted[bi + 1];
    const wordDurationMs =
      b.durationMs > 0
        ? b.durationMs
        : next
          ? Math.max(0, next.offsetMs - b.offsetMs)
          : Math.max(0, durationMs - b.offsetMs);
    out.push({ text: word, offsetMs: b.offsetMs, durationMs: wordDurationMs });
    bi += 1;
  }
  return out;
}

/** Shift all offsets by subtracting leading trim (clamped at 0). */
export function applyLeadingTrim(
  words: WordTiming[],
  leadingTrimMs: number,
): WordTiming[] {
  if (leadingTrimMs <= 0) return words;
  return words.map((w) => ({
    ...w,
    offsetMs: Math.max(0, w.offsetMs - leadingTrimMs),
  }));
}

/**
 * Given absolute playback clock (AudioContext.currentTime) and segment start,
 * return the revealed word index (inclusive) and current highlight index.
 */
export function wordIndexAtOffset(
  words: WordTiming[],
  offsetMs: number,
): { revealedThrough: number; current: number } {
  if (words.length === 0) return { revealedThrough: -1, current: -1 };
  if (offsetMs < 0) return { revealedThrough: -1, current: -1 };

  let current = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const end = w.offsetMs + Math.max(w.durationMs, 1);
    if (offsetMs >= w.offsetMs) current = i;
    if (offsetMs < end && offsetMs >= w.offsetMs) {
      return { revealedThrough: i, current: i };
    }
  }
  // Past last word
  const last = words.length - 1;
  return { revealedThrough: last, current: last };
}
