/** Arabic script (including presentation forms). */
const ARABIC_RE =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
/** Latin letters (incl. PT accents). */
const LATIN_RE = /[A-Za-zÀ-ÖØ-öø-ÿ]/;

export type ChatSpanKind = 'pt' | 'eg';

export type ChatSpan = {
  kind: ChatSpanKind;
  text: string;
};

/** Line role for UI / acceptance tags. */
export type ChatLineKind = 'pt' | 'eg' | 'mix';

export type ChatLine = {
  kind: ChatLineKind;
  spans: ChatSpan[];
  /** Plain display text (no tags). */
  text: string;
  /**
   * Optional Azure pt-PT voice for this line's Portuguese spans
   * (cast characters in convo review). Defaults to Nour's PT voice.
   */
  ptVoiceId?: string;
};

/** @deprecated Prefer ChatLine — kept for TTS lang args. */
export type ChatSentenceLang = 'eg' | 'tl';

/**
 * Strip Portuguese immediately followed by `(…)` that contains Arabic letters
 * (model transliteration like `quanto (كوانتو)` or `</pt> (كوانتو)`).
 */
export function stripPtTransliteration(text: string): string {
  if (!text) return text;
  // After a closed <pt> span
  let out = text.replace(
    /(<\/pt>)\s*\(([^)]*[\u0600-\u06FF][^)]*)\)/gi,
    '$1',
  );
  // After Latin / PT word(s) outside tags
  out = out.replace(
    /([A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ''\-]*)\s*\(([^)]*[\u0600-\u06FF][^)]*)\)/g,
    '$1',
  );
  return out;
}

/** Detagged Portuguese-only text from a reply (for grader CHARACTER_LAST_TL). */
export function extractPtOnly(text: string): string {
  const lines = parsePtReply(text);
  const parts: string[] = [];
  for (const line of lines) {
    for (const span of line.spans) {
      if (span.kind === 'pt' && span.text.trim()) parts.push(span.text.trim());
    }
  }
  return parts.join(' ').trim();
}

/** Strip all `<pt>` / `</pt>` tags, leaving inner text. */
export function stripPtTags(text: string): string {
  return text.replace(/<\/?pt>/gi, '');
}

const TASK_RE = /<task>([\s\S]*?)<\/task>/i;

/** Inner text of the first `<task>…</task>`, or null. */
export function extractTask(text: string): string | null {
  if (!text) return null;
  const m = text.match(TASK_RE);
  if (!m) return null;
  const inner = (m[1] ?? '').trim();
  return inner || null;
}

/** Remove `<task>…</task>` blocks (and leftover empty lines). */
export function stripTaskTags(text: string): string {
  if (!text) return text;
  return text
    .replace(/<task>[\s\S]*?<\/task>/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Closing teach turn: no `<task>`, Egyptian close that lists what they can
 * say / asks what next.
 */
export function looksLikeTeachRecap(text: string): boolean {
  if (extractTask(text)) return false;
  const body = stripTaskTags(stripPtTags(text));
  if (!body.trim()) return false;
  return /عايز\s*(ن|ت)?ت?علم|بقيت\s*تعرف|تقدر\s*تقول|دلوقتي|خلّ?صت|إيه\s*كمان|تحب\s*(ن|ت)?ت?علم|جاهز\s*تقول|عايز\s*تجرب|تحب\s*نكمل|إيه\s*تاني|نسيبها\s*لبكرة/.test(
    body,
  );
}

function classifyLine(spans: ChatSpan[]): ChatLineKind {
  const hasPt = spans.some((s) => s.kind === 'pt' && s.text.trim());
  const hasEg = spans.some((s) => s.kind === 'eg' && s.text.trim());
  if (hasPt && hasEg) return 'mix';
  if (hasEg) return 'eg';
  return 'pt';
}

function lineText(spans: ChatSpan[]): string {
  return spans
    .map((s) => s.text)
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Fallback: promote untagged Latin runs inside an Egyptian chunk into PT spans.
 */
function promoteUntaggedLatin(spans: ChatSpan[]): ChatSpan[] {
  const out: ChatSpan[] = [];
  for (const span of spans) {
    if (span.kind === 'pt' || !LATIN_RE.test(span.text)) {
      if (span.text) out.push(span);
      continue;
    }
    // Split eg text on Latin phrases (keep consecutive Latin words together as one LTR span)
    const re =
      /[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ0-9'''\-]*(?:[ \t]+[A-Za-zÀ-ÖØ-öø-ÿ0-9'''\-]+)*/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(span.text)) !== null) {
      if (m.index > last) {
        const eg = span.text.slice(last, m.index);
        if (eg) out.push({ kind: 'eg', text: eg });
      }
      out.push({ kind: 'pt', text: m[0] });
      last = m.index + m[0].length;
    }
    if (last < span.text.length) {
      const eg = span.text.slice(last);
      if (eg) out.push({ kind: 'eg', text: eg });
    }
  }
  return out.filter((s) => s.text.length > 0);
}

/**
 * Parse one finished line (no newlines) into spans.
 * Unclosed `<pt>` is closed at end of line.
 * Untagged Latin → Portuguese.
 */
export function parsePtLine(rawLine: string): ChatLine {
  const line = stripPtTransliteration(rawLine).replace(/\r$/, '');
  if (!line.trim()) {
    return { kind: 'pt', spans: [], text: '' };
  }

  const spans: ChatSpan[] = [];
  let i = 0;
  let inPt = false;
  let buf = '';

  const flush = () => {
    if (!buf) return;
    spans.push({ kind: inPt ? 'pt' : 'eg', text: buf });
    buf = '';
  };

  while (i < line.length) {
    if (!inPt && line.slice(i, i + 4).toLowerCase() === '<pt>') {
      flush();
      inPt = true;
      i += 4;
      continue;
    }
    if (inPt && line.slice(i, i + 5).toLowerCase() === '</pt>') {
      flush();
      inPt = false;
      i += 5;
      continue;
    }
    // Hold incomplete tag at end is handled by caller; here we treat leftover as text
    buf += line[i];
    i += 1;
  }
  // Close unclosed <pt> at end of line
  flush();

  // If the whole line was Latin with no tags, mark as PT
  let finalSpans = spans;
  if (
    finalSpans.length === 1 &&
    finalSpans[0].kind === 'eg' &&
    LATIN_RE.test(finalSpans[0].text) &&
    !ARABIC_RE.test(finalSpans[0].text)
  ) {
    finalSpans = [{ kind: 'pt', text: finalSpans[0].text }];
  } else {
    finalSpans = promoteUntaggedLatin(finalSpans);
  }

  // Drop empty
  finalSpans = finalSpans.filter((s) => s.text.length > 0);
  // Pure punctuation / emoji with no letters → treat as eg if any arabic nearby else pt
  const kind = classifyLine(finalSpans);
  return {
    kind,
    spans: finalSpans,
    text: lineText(finalSpans),
  };
}

/** Parse a finished reply into ordered lines. */
export function parsePtReply(text: string): ChatLine[] {
  const cleaned = stripPtTransliteration(text);
  const rawLines = cleaned.split(/\n+/);
  const lines: ChatLine[] = [];
  for (const raw of rawLines) {
    if (!raw.trim()) continue;
    const line = parsePtLine(raw);
    if (line.spans.length === 0 && !line.text) continue;
    lines.push(line);
  }
  return lines;
}

/**
 * Incremental stream parser: emit finished lines when a newline arrives.
 * Holds partial `<pt` / `</pt>` across chunks; closes unclosed `<pt>` on flush / line end.
 */
export function createIncrementalPtParser(): {
  push: (delta: string) => ChatLine[];
  flush: () => ChatLine[];
} {
  let buffer = '';
  /** Incomplete tag fragment at end of buffer (e.g. `<p`, `</p`). */
  let hold = '';

  function absorb(delta: string): string {
    const combined = hold + delta;
    hold = '';
    // If combined ends with a partial tag opener/closer, hold it back
    const partial = combined.match(/<\/?p?t?$/i);
    if (partial && partial.index !== undefined) {
      const idx = partial.index;
      // Only hold if it looks like start of <pt> or </pt>
      const frag = combined.slice(idx);
      if (
        '<pt>'.startsWith(frag.toLowerCase()) ||
        '</pt>'.startsWith(frag.toLowerCase())
      ) {
        hold = frag;
        return combined.slice(0, idx);
      }
    }
    return combined;
  }

  return {
    push(delta: string) {
      buffer += absorb(stripPtTransliteration(delta));
      const out: ChatLine[] = [];
      while (true) {
        const nl = buffer.search(/\r?\n/);
        if (nl < 0) break;
        const raw = buffer.slice(0, nl);
        buffer = buffer.slice(nl).replace(/^\r?\n/, '');
        if (raw.trim()) out.push(parsePtLine(raw));
      }
      return out;
    },
    flush() {
      const leftover = hold + buffer;
      hold = '';
      buffer = '';
      const cleaned = stripPtTransliteration(leftover);
      if (!cleaned.trim()) return [];
      // May still contain newlines
      return parsePtReply(cleaned);
    },
  };
}

/** Acceptance / logging tag for a line. */
export function chatLineTag(kind: ChatLineKind): '[PT]' | '[EG]' | '[MIX]' {
  if (kind === 'pt') return '[PT]';
  if (kind === 'eg') return '[EG]';
  return '[MIX]';
}

/** Re-tag a line for storage / done.reply. */
export function serializeChatLine(line: ChatLine): string {
  return line.spans
    .map((s) => (s.kind === 'pt' ? `<pt>${s.text}</pt>` : s.text))
    .join('')
    .trim();
}

export function serializeChatReply(lines: ChatLine[]): string {
  return lines
    .map(serializeChatLine)
    .filter((s) => s.length > 0)
    .join('\n');
}

/**
 * True when a raw line is garbage (§0.1): Latin inside Arabic that isn't
 * wrapped in `<pt>`, or unknown parenthesised Latin (e.g. `(curriglia)أ`).
 * Build lines `<pt>x</pt> = …` stay — Latin is inside tags.
 * Pure untagged Portuguese lines are kept (promoted to PT on parse).
 */
export function isGarbageChatLine(raw: string): boolean {
  const t = raw.trim();
  if (!t) return false;
  // Unknown parenthesised Latin stuck to Arabic (e.g. `(curriglia)أ`).
  if (
    /\([A-Za-zÀ-ÖØ-öø-ÿ][^)]*\)\s*[\u0600-\u06FF]|[\u0600-\u06FF]\s*\([A-Za-zÀ-ÖØ-öø-ÿ]/u.test(
      t,
    )
  ) {
    return true;
  }
  // After removing well-formed <pt>…</pt>, Latin + Arabic together = garbage.
  const withoutPt = t.replace(/<pt>[\s\S]*?<\/pt>/gi, ' ');
  return LATIN_RE.test(withoutPt) && ARABIC_RE.test(withoutPt);
}

/**
 * Drop garbage lines (§0.1). Runs on every free-talk reply (teach and chat).
 * If everything would be dropped, keep the original.
 */
export function dropGarbageLines(text: string): string {
  if (!text.trim()) return text;
  const cleaned = stripPtTransliteration(text);
  const rawLines = cleaned.split(/\n+/);
  const kept = rawLines.filter((raw) => raw.trim() && !isGarbageChatLine(raw));
  if (kept.length === 0) return text;
  if (kept.length === rawLines.filter((r) => r.trim()).length) {
    return cleaned === text ? text : cleaned;
  }
  return kept.map((r) => r.trim()).join('\n');
}

/**
 * On non-teach turns, drop Egyptian lines that contain Portuguese
 * (`kind === 'mix'` after parse — covers `<pt>` and untagged Latin),
 * and strip any hallucinated `<task>` blocks.
 * When `dropPureEg` is set (learner wrote no Arabic), also drop pure EG lines.
 * Teach turns pass through unchanged.
 * If nothing would remain, return '' so the turn route can re-run as explain.
 */
export function filterNonTeachReply(
  text: string,
  teach: boolean,
  opts?: { dropPureEg?: boolean },
): string {
  if (!text.trim()) return text;
  if (teach) return text;
  const withoutTask = stripTaskTags(text);
  const lines = parsePtReply(withoutTask);
  const kept = lines.filter((line) => {
    if (line.kind === 'mix') return false;
    if (opts?.dropPureEg && line.kind === 'eg') return false;
    return true;
  });
  if (kept.length === 0) return '';
  if (kept.length === lines.length && withoutTask === text) {
    // Nothing dropped — prefer original tagging.
    return text;
  }
  if (kept.length === lines.length) return withoutTask;
  return serializeChatReply(kept);
}
