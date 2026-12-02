/**
 * Deterministic post-fixes for common model slips in free-chat replies.
 * Applied after stream, before save/UI.
 */

const PHRASE_FIXES: Array<{ from: RegExp; to: string }> = [
  // Feminine article with bica
  { from: /\bum\s+bica\b/gi, to: 'uma bica' },
  // Spanish 2sg → pt-PT tu
  { from: /\bTrabajas\b/g, to: 'Trabalhas' },
  { from: /\btrabajas\b/g, to: 'trabalhas' },
];

const GUSTA_RE = /\bgusta\b/i;

/**
 * Strip banned endearments. Keep «يا عمر» (name) and «يا سيدي».
 */
const ENDEARMENT_RE =
  /يا\s*حبيبتي|يا\s*حبيبي|يا\s*عمري|يا\s*قلبي/g;

export function stripEndearments(text: string): string {
  if (!text.trim()) return text;
  return text
    .replace(ENDEARMENT_RE, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Apply the tiny fix table; log Spanish leftovers that we don't auto-rewrite. */
export function applyChatOutputFixes(text: string): string {
  if (!text.trim()) return text;
  let out = stripEndearments(text);
  for (const { from, to } of PHRASE_FIXES) {
    out = out.replace(from, to);
  }
  if (GUSTA_RE.test(out)) {
    console.warn(
      JSON.stringify({
        tag: 'v2_chat_output_fix',
        issue: 'gusta',
        note: 'Spanish gostar slip — not auto-rewritten',
        sample: out.slice(0, 160),
      }),
    );
  }
  return out;
}
