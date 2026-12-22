'use client';

import { chatLinesToRt, parsePtReply, type ChatLine } from '@a-z-talkie/shared';
import { RichText } from '@/components/v2/RichText';
import { isArabicTranslationLine } from '@/lib/v2/session/translationLine';

function stripTagLiterals(text: string): string {
  return text.replace(/<\/?pt>/gi, '');
}

function displayLines(text: string, hideEg: boolean): ChatLine[] {
  return parsePtReply(text)
    .map((line) => {
      // Hide an entire Arabic translation line (including correction lines with quoted PT phrases).
      if (hideEg && (line.kind === 'eg' || isArabicTranslationLine(line.text))) {
        return null;
      }
      const spans = line.spans
        .map((span) => ({
          ...span,
          text: stripTagLiterals(span.text),
        }))
        .map((span) => {
          if (!span.text) return null;
          if (hideEg && span.kind === 'eg') {
            return { kind: 'pt' as const, text: ' ' };
          }
          return span;
        })
        .filter((span): span is ChatLine['spans'][number] => Boolean(span));
      if (!spans.length) return null;
      const joined = spans
        .map((span) => span.text)
        .join('')
        .replace(/["«»]\s*["«»]/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/\s+([.,!?])/g, '$1')
        .trim();
      if (!joined) return null;
      const kind =
        spans.every((span) => span.kind === 'pt')
          ? 'pt'
          : spans.every((span) => span.kind === 'eg')
            ? 'eg'
            : 'mix';
      return {
        kind,
        spans: hideEg ? [{ kind: 'pt' as const, text: joined }] : spans,
        text: joined,
      } satisfies ChatLine;
    })
    .filter((line): line is ChatLine => Boolean(line?.text));
}

export function sessionHasEgyptian(text: string): boolean {
  return parsePtReply(text).some(
    (line) =>
      line.kind === 'eg' || line.spans.some((span) => span.kind === 'eg'),
  );
}

/** Mixed Arabic and Portuguese through parse + rich text. Never concatenate. */
export function SessionRichText({
  text,
  onDark = false,
  hideEg = false,
}: {
  text: string;
  onDark?: boolean;
  hideEg?: boolean;
}) {
  const segments = chatLinesToRt(displayLines(text, hideEg));
  if (!segments.length) return null;
  return (
    <RichText
      segments={segments}
      tone={onDark ? 'onDark' : 'default'}
      className="whitespace-pre-wrap"
    />
  );
}
