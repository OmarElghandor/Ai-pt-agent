/**
 * Caption underline helpers (14f §4) — pure, for tests + UI.
 */

export type CaptionToken = {
  text: string;
  start: number;
  end: number;
  key?: boolean;
  /** MSA gloss for the starred chip (14f §8). */
  meaning_ar?: string;
};

export function currentTokenIndexAt(
  t: number,
  tokens: CaptionToken[],
): number | null {
  let idx: number | null = null;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i]!.start <= t) idx = i;
    else break;
  }
  return idx;
}

export function starredTokenOnLine(
  tokens: CaptionToken[],
): CaptionToken | null {
  return tokens.find((tok) => tok.key) ?? null;
}
