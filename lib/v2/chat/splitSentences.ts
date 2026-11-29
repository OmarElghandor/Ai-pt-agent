/** Arabic script (including presentation forms). */
const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
/** Latin letters (incl. PT accents). */
const LATIN_RE = /[A-Za-zÀ-ÖØ-öø-ÿ]/;

export type ChatSentenceLang = 'eg' | 'tl';

export type ChatSentence = {
  text: string;
  lang: ChatSentenceLang;
};

/**
 * Mark a sentence for audio/UI:
 * - Arabic (or mixed Arabic+Latin) → Egyptian / OmniTTS
 * - Latin only → pt-PT / Azure
 */
export function classifySentenceScript(text: string): ChatSentenceLang {
  const hasArabic = ARABIC_RE.test(text);
  const hasLatin = LATIN_RE.test(text);
  if (hasArabic) return 'eg';
  if (hasLatin) return 'tl';
  // punctuation-only / empty → treat as tl (won't play)
  return 'tl';
}

/** Find end of first finished sentence; returns index after the terminator. */
function firstSentenceEnd(buffer: string): number {
  for (let i = 0; i < buffer.length; i += 1) {
    const ch = buffer[i];
    if (ch === '\n' || ch === '\r') {
      let j = i + 1;
      while (j < buffer.length && (buffer[j] === '\n' || buffer[j] === '\r')) {
        j += 1;
      }
      return j;
    }
    if (ch === '.' || ch === '!' || ch === '?' || ch === '…' || ch === '؟') {
      let j = i + 1;
      while (j < buffer.length && /\s/.test(buffer[j])) j += 1;
      // Need trailing whitespace/end, or we're at end of a finished chunk with space.
      if (j > i + 1 || j === buffer.length) return j;
    }
  }
  return -1;
}

/**
 * Split a complete (or trailing) buffer into finished sentences + remainder.
 * Sentence ends: . ! ? … ؟ and newlines.
 */
export function splitCompleteSentences(buffer: string): {
  sentences: ChatSentence[];
  rest: string;
} {
  const sentences: ChatSentence[] = [];
  let rest = buffer;
  while (rest.length > 0) {
    const end = firstSentenceEnd(rest);
    if (end < 0) break;
    // Only treat as finished if terminator is followed by space/newline/end,
    // or we already advanced past whitespace.
    const raw = rest.slice(0, end).trim();
    rest = rest.slice(end);
    if (raw) {
      sentences.push({ text: raw, lang: classifySentenceScript(raw) });
    }
  }
  return { sentences, rest };
}

/**
 * Incremental splitter for streamed text: feed deltas, emit completed sentences.
 * A sentence is complete when a terminator is followed by whitespace (or flush).
 */
export function createIncrementalSentenceSplitter(): {
  push: (delta: string) => ChatSentence[];
  flush: () => ChatSentence[];
} {
  let buffer = '';
  return {
    push(delta: string) {
      buffer += delta;
      const out: ChatSentence[] = [];
      // Require whitespace after terminator so "3.14" mid-stream is safer;
      // also emit when terminator is followed by more text starting next sentence.
      while (true) {
        const end = firstSentenceEnd(buffer);
        if (end < 0) break;
        // If end is mid-buffer without consuming a clear break, still take it
        // when end < length (whitespace consumed) or terminator at end with
        // following content already in buffer after whitespace.
        const slice = buffer.slice(0, end);
        // Hold back if terminator is at very end with no trailing space yet
        // (model may still be writing "bem?" → "bem?!")
        const last = slice.trimEnd();
        const term = last[last.length - 1];
        const isTerm =
          term === '.' ||
          term === '!' ||
          term === '?' ||
          term === '…' ||
          term === '؟';
        if (isTerm && end === buffer.length && !/\s$/.test(slice) && !/[\n\r]$/.test(slice)) {
          break;
        }
        const raw = slice.trim();
        buffer = buffer.slice(end);
        if (raw) out.push({ text: raw, lang: classifySentenceScript(raw) });
      }
      return out;
    },
    flush() {
      const trimmed = buffer.trim();
      buffer = '';
      if (!trimmed) return [];
      return [{ text: trimmed, lang: classifySentenceScript(trimmed) }];
    },
  };
}

/** Split a finished reply into ordered sentences (for resume / non-stream). */
export function splitReplyIntoSentences(text: string): ChatSentence[] {
  const { sentences, rest } = splitCompleteSentences(text);
  const tail = rest.trim();
  if (tail) {
    sentences.push({ text: tail, lang: classifySentenceScript(tail) });
  }
  return sentences;
}
