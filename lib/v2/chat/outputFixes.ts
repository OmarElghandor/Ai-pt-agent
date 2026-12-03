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

/**
 * Tokens immediately before a clitic that keep legitimate pt-PT proclisis.
 */
const PROCLISIS_TRIGGERS = new Set([
  'não',
  'nao',
  'nunca',
  'jamais',
  'nada',
  'ninguém',
  'ninguem',
  'nenhum',
  'nenhuma',
  'nenhuns',
  'nenhumas',
  'alguém',
  'alguem',
  'algo',
  'que',
  'quem',
  'quando',
  'onde',
  'como',
  'porque',
  'porquê',
  'se',
  'já',
  'ja',
  'ainda',
  'também',
  'tambem',
  'só',
  'so',
  'sempre',
  'talvez',
]);

export type AffirmativeProclisisHit = {
  quote: string;
  fix: string;
  index: number;
};

function capitalizeFirst(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Detect affirmative proclisis (Brazilian-style clitic before the verb).
 * Example: «me dizes» → «diz-me», «Depois me contas» → «Depois contas-me».
 */
export function findAffirmativeProclisis(
  text: string,
): AffirmativeProclisisHit | null {
  if (!text.trim()) return null;
  // Lead must not be a hyphen (already enclitic: dizes-me).
  const re =
    /(^|[^A-Za-zÀ-ÖØ-öø-ÿ\-])((?:me|te|se|nos|vos|lhe|lhes))\s+([A-Za-zÀ-ÖØ-öø-ÿ]+)/giu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const lead = m[1] ?? '';
    const clitic = m[2]!;
    const verb = m[3]!;
    if (verb.includes('-') || verb.length < 2) continue;

    const before = text.slice(0, m.index + lead.length).trimEnd();
    const prevMatch = before.match(/([A-Za-zÀ-ÖØ-öø-ÿ]+)\s*$/u);
    const prev = prevMatch?.[1]?.toLowerCase() ?? '';
    if (prev && PROCLISIS_TRIGGERS.has(prev)) continue;

    const quote = `${clitic} ${verb}`;
    const cliticLower = clitic.toLowerCase();
    const startOfChunk = m.index + lead.length;
    const atSentenceStart =
      startOfChunk === 0 || /[.!?…]\s*$/.test(text.slice(0, startOfChunk));
    const capitalize =
      atSentenceStart || /^[A-ZÀ-ÖØ]/.test(clitic);
    const verbFinal = capitalize
      ? capitalizeFirst(verb.toLowerCase())
      : verb;
    const fix = `${verbFinal}-${cliticLower}`;
    return { quote, fix, index: startOfChunk };
  }
  return null;
}

/** Rewrite all affirmative proclisis hits in a string. */
export function fixAffirmativeProclisis(text: string): string {
  if (!text.trim()) return text;
  let out = text;
  for (let n = 0; n < 8; n++) {
    const hit = findAffirmativeProclisis(out);
    if (!hit) break;
    out =
      out.slice(0, hit.index) +
      hit.fix +
      out.slice(hit.index + hit.quote.length);
  }
  return out;
}

/** Apply the tiny fix table; log Spanish leftovers that we don't auto-rewrite. */
export function applyChatOutputFixes(text: string): string {
  if (!text.trim()) return text;
  let out = stripEndearments(text);
  for (const { from, to } of PHRASE_FIXES) {
    out = out.replace(from, to);
  }
  out = fixAffirmativeProclisis(out);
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
