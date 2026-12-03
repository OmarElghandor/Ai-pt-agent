import type { ChatLine } from './parsePtSpans';

export type ChatBubbleGroupKind = 'build' | 'sentence' | 'note' | 'pt';

export type ChatBubbleGroup = {
  kind: ChatBubbleGroupKind;
  lines: ChatLine[];
  /** Inclusive start index into the original lines array. */
  startIndex: number;
};

const BUILD_HEADER_RE = /^هنبني الجملة كده:?\s*$/u;

/** Gloss line: Portuguese piece then `=` (optionally with Arabic). */
function isGlossLine(line: ChatLine): boolean {
  if (line.kind === 'pt') return false;
  const hasPt = line.spans.some((s) => s.kind === 'pt');
  if (!hasPt) return false;
  return /=\s*\S/.test(line.text) || /\s=\s/.test(line.text);
}

function isBuildHeader(line: ChatLine): boolean {
  return BUILD_HEADER_RE.test(line.text.trim());
}

const MAX_GROUPS = 3;

function mergeConsecutive(lines: ChatLine[]): ChatBubbleGroup[] {
  const groups: ChatBubbleGroup[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const kind: ChatBubbleGroupKind = line.kind === 'pt' ? 'pt' : 'note';
    const last = groups[groups.length - 1];
    if (last && last.kind === kind) {
      last.lines.push(line);
    } else {
      groups.push({ kind, lines: [line], startIndex: i });
    }
  }
  return groups;
}

/** Fold until ≤ MAX_GROUPS by appending into the last group. */
function capGroups(groups: ChatBubbleGroup[]): ChatBubbleGroup[] {
  if (groups.length <= MAX_GROUPS) return groups;
  const kept = groups.slice(0, MAX_GROUPS - 1);
  const rest = groups.slice(MAX_GROUPS - 1);
  const first = rest[0]!;
  const folded: ChatBubbleGroup = {
    kind: first.kind,
    lines: rest.flatMap((g) => g.lines),
    startIndex: first.startIndex,
  };
  return [...kept, folded];
}

/**
 * Detect «هنبني الجملة كده:» build replies → build / sentence / note (≤3).
 * Otherwise merge consecutive PT and EG/mix runs, then cap at 3.
 */
export function groupChatBubbles(lines: ChatLine[]): ChatBubbleGroup[] {
  if (lines.length === 0) return [];

  const headerIdx = lines.findIndex(isBuildHeader);
  if (headerIdx === 0) {
    let i = 1;
    while (i < lines.length && isGlossLine(lines[i]!)) i++;
    const buildLines = lines.slice(0, i);
    let sentence: ChatLine | null = null;
    let sentenceIdx = -1;
    if (i < lines.length && lines[i]!.kind === 'pt') {
      sentence = lines[i]!;
      sentenceIdx = i;
      i++;
    }
    const noteLines = lines.slice(i);
    const out: ChatBubbleGroup[] = [
      { kind: 'build', lines: buildLines, startIndex: 0 },
    ];
    if (sentence) {
      out.push({
        kind: 'sentence',
        lines: [sentence],
        startIndex: sentenceIdx,
      });
    }
    if (noteLines.length > 0) {
      out.push({
        kind: 'note',
        lines: noteLines,
        startIndex: noteLines.length ? i : lines.length,
      });
    }
    return capGroups(out);
  }

  return capGroups(mergeConsecutive(lines));
}

/**
 * Which groups have at least one line among the first `visibleCount` lines.
 * Lines inside a visible group are clipped to those already revealed.
 */
export function visibleBubbleGroups(
  lines: ChatLine[],
  visibleCount: number,
): ChatBubbleGroup[] {
  const groups = groupChatBubbles(lines);
  if (visibleCount <= 0) return [];
  const out: ChatBubbleGroup[] = [];
  for (const g of groups) {
    const end = g.startIndex + g.lines.length;
    if (g.startIndex >= visibleCount) break;
    const take = Math.min(end, visibleCount) - g.startIndex;
    if (take <= 0) continue;
    out.push({
      kind: g.kind,
      lines: g.lines.slice(0, take),
      startIndex: g.startIndex,
    });
  }
  return out;
}
