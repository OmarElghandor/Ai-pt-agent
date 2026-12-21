'use client';

import { chatLinesToRt, parsePtReply } from '@a-z-talkie/shared';
import { RichText } from '@/components/v2/RichText';

/** Mixed Arabic and Portuguese through parse + rich text. Never concatenate. */
export function SessionRichText({
  text,
  onDark = false,
}: {
  text: string;
  onDark?: boolean;
}) {
  const segments = chatLinesToRt(parsePtReply(text));
  if (!segments.length) return null;
  return (
    <RichText
      segments={segments}
      tone={onDark ? 'onDark' : 'default'}
      className="whitespace-pre-wrap"
    />
  );
}
