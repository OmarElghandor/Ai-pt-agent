import type { RtSegment } from '../rt';
import type { ChatLine, ChatSpan } from './parsePtSpans';

/** Map a chat span onto a rich-text segment. Target language is `tl`. */
export function chatSpanToRt(span: ChatSpan): RtSegment {
  return {
    text: span.text,
    lang: span.kind === 'pt' ? 'tl' : 'eg',
  };
}

/** Flatten parsed chat lines into rich-text segments. Never concatenate mixed strings. */
export function chatLinesToRt(lines: ChatLine[]): RtSegment[] {
  const out: RtSegment[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    for (const span of line.spans) {
      if (!span.text) continue;
      out.push(chatSpanToRt(span));
    }
    if (i < lines.length - 1) {
      out.push({ text: '\n', lang: line.kind === 'pt' ? 'tl' : 'eg' });
    }
  }
  return out;
}
