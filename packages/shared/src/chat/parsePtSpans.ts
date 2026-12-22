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
  ptVoiceId?: string;
};

/**
 * Strip Portuguese immediately followed by `(…)` that contains Arabic letters
 * (model transliteration like `quanto (كوانتو)` or `</pt> (كوانتو)`).
 */
export function stripPtTransliteration(text: string): string {
  if (!text) return text;
  let out = text.replace(/(<\/pt>)\s*\(([^)]*[\u0600-\u06FF][^)]*)\)/gi, '$1');
  out = out.replace(
    /([A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ''\-]*)\s*\(([^)]*[\u0600-\u06FF][^)]*)\)/g,
    '$1',
  );
  return out;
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

function promoteUntaggedLatin(spans: ChatSpan[]): ChatSpan[] {
  const out: ChatSpan[] = [];
  for (const span of spans) {
    if (span.kind === 'pt' || !LATIN_RE.test(span.text)) {
      if (span.text) out.push(span);
      continue;
    }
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
    buf += line[i];
    i += 1;
  }
  flush();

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

  finalSpans = finalSpans.filter((s) => s.text.length > 0);
  const kind = classifyLine(finalSpans);
  return {
    kind,
    spans: finalSpans,
    text: lineText(finalSpans),
  };
}

export function parsePtReply(text: string): ChatLine[] {
  const cleaned = stripPtTransliteration(stripTaskTags(text));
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

export function createIncrementalPtParser(): {
  push: (delta: string) => ChatLine[];
  flush: () => ChatLine[];
} {
  let buffer = '';
  let hold = '';

  function absorb(delta: string): string {
    const combined = hold + delta;
    hold = '';
    const partial = combined.match(/<\/?p?t?$/i);
    if (partial && partial.index !== undefined) {
      const idx = partial.index;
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
      return parsePtReply(cleaned);
    },
  };
}

/** Detagged Portuguese-only text from a reply. */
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
