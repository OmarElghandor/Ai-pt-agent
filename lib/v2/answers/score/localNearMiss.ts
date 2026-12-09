/**
 * Deterministic near-miss scoring (22 §4.2) — no LLM.
 * Compares transcript to the closest accepted answer by token diff.
 */
import { stripAccents } from '@/lib/v2/answers/normalize';
import {
  normalizeSpoken,
  normalizeTypedExact,
} from './normalizeSpoken';
import type { ScoreError, ScoreInputMode } from './types';

const POLITE =
  /^(por favor|se faz favor)$/i;
const JA = /^j[aá]$/i;
const OBRIGAD = /^obrigad[oa]$/i;

const AGREEMENT_PAIRS: Array<[string, string]> = [
  ['um', 'uma'],
  ['uma', 'um'],
  ['o', 'a'],
  ['a', 'o'],
  ['os', 'as'],
  ['as', 'os'],
  ['obrigado', 'obrigada'],
  ['obrigada', 'obrigado'],
  ['bom', 'boa'],
  ['boa', 'bom'],
];

function foldToken(t: string): string {
  return stripAccents(t.toLowerCase());
}

function tokenizeNorm(s: string, mode: ScoreInputMode): string[] {
  const n =
    mode === 'spoken' ? normalizeSpoken(s) : normalizeTypedExact(s);
  return n.split(/\s+/).filter(Boolean);
}

function isAgreementSwap(a: string, b: string): boolean {
  const fa = foldToken(a);
  const fb = foldToken(b);
  return AGREEMENT_PAIRS.some(
    ([x, y]) => (fa === x && fb === y) || (fa === y && fb === x),
  );
}

/**
 * Tu-form often adds -s to 3sg (está→estás). Those are register/verb, not noun plural.
 * Keep this list small; anything else with a short stem goes to the LLM.
 */
const VERB_2SG_STEMS = new Set([
  'esta',
  'volta',
  'fala',
  'gosta',
  'chama',
  'trabalha',
  'mora',
  'fica',
  'precisa',
  'olha',
  'anda',
  'chega',
  'come',
  'bebe',
  'vive',
  'pode',
  'quer',
]);

function pluralStemDiff(a: string, b: string): boolean {
  const fa = foldToken(a);
  const fb = foldToken(b);
  const shorter = fa.length <= fb.length ? fa : fb;
  const longer = fa.length <= fb.length ? fb : fa;
  if (longer !== shorter + 's') return false;
  // Noun plural only (plan: final -s on a beat noun) — not verb 2sg.
  if (VERB_2SG_STEMS.has(shorter)) return false;
  return shorter.length >= 3;
}

function oneLetterSmallWord(a: string, b: string): boolean {
  const fa = foldToken(a);
  const fb = foldToken(b);
  if (fa.length <= 2 && fb.length <= 2 && fa !== fb) {
    // a/o, e/é already folded
    if ((fa === 'a' && fb === 'o') || (fa === 'o' && fb === 'a')) return true;
    if (fa.length === 1 && fb.length === 1) return true;
  }
  return false;
}

export type LocalNearMissHit = {
  corrected_tl: string;
  errors: ScoreError[];
};

/**
 * If the transcript differs from the closest accepted by exactly one allowed
 * near-miss pattern, return that hit. Otherwise null → caller uses LLM.
 */
export function tryLocalNearMiss(
  transcript: string,
  accepted: string[],
  inputMode: ScoreInputMode,
  testedItemIds?: string[],
): LocalNearMissHit | null {
  if (!accepted.length) return null;

  const tTokens = tokenizeNorm(transcript, inputMode);
  if (!tTokens.length) return null;

  let best: { acc: string; aTokens: string[]; dist: number } | null = null;
  for (const acc of accepted) {
    const aTokens = tokenizeNorm(acc, inputMode);
    if (!aTokens.length) continue;
    const dist = tokenEditDistance(tTokens, aTokens);
    if (!best || dist < best.dist) best = { acc, aTokens, dist };
  }
  if (!best || best.dist > 3) return null;

  const { acc, aTokens } = best;
  const classified = classifyDiff(tTokens, aTokens, testedItemIds);
  if (!classified) return null;

  return { corrected_tl: acc, errors: classified };
}

function tokenEditDistance(a: string[], b: string[]): number {
  // Levenshtein on tokens
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    Array(n + 1).fill(0),
  );
  for (let i = 0; i <= m; i++) dp[i]![0] = i;
  for (let j = 0; j <= n; j++) dp[0]![j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = foldToken(a[i - 1]!) === foldToken(b[j - 1]!) ? 0 : 1;
      dp[i]![j] = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + cost,
      );
    }
  }
  return dp[m]![n]!;
}

/**
 * Align tokens and allow only one category of near-miss (possibly multi-token
 * polite missing, or one swap). Returns errors or null if too complex.
 */
function classifyDiff(
  got: string[],
  want: string[],
  testedItemIds?: string[],
): ScoreError[] | null {
  // Strip matching polite / já from ends for comparison after checking missing
  const gotFold = got.map(foldToken);
  const wantFold = want.map(foldToken);

  // Accent-only: same fold tokens
  if (
    gotFold.length === wantFold.length &&
    gotFold.every((t, i) => t === wantFold[i])
  ) {
    // identical after fold → accent/punct only (typed path usually caught earlier)
    return [{ type: 'accent_spelling', words: got }];
  }

  // Missing polite phrase / já at end (or anywhere as single extras in want)
  const politeMissing = missingOnlyPoliteOrJa(gotFold, wantFold, got, want);
  if (politeMissing) return politeMissing;

  // Missing obrigado when not tested item
  const thanksMissing = missingOnlyObrigado(gotFold, wantFold, testedItemIds);
  if (thanksMissing) return thanksMissing;

  // Missing leading greeting (tip only)
  const greetMissing = missingOnlyLeadingGreeting(gotFold, wantFold, want);
  if (greetMissing) return greetMissing;

  // Single substitution
  if (got.length === want.length) {
    const diffs: number[] = [];
    for (let i = 0; i < got.length; i++) {
      if (gotFold[i] !== wantFold[i]) diffs.push(i);
    }
    if (diffs.length === 1) {
      const i = diffs[0]!;
      const g = got[i]!;
      const w = want[i]!;
      // Prefer small_word for bare a↔o (article-as-small-word in «a que» / «o que»)
      if (oneLetterSmallWord(g, w)) {
        return [{ type: 'small_word', words: [g, w] }];
      }
      if (isAgreementSwap(g, w)) {
        return [{ type: 'agreement', words: [g, w] }];
      }
      if (pluralStemDiff(g, w)) {
        return [{ type: 'agreement', words: [g, w] }];
      }
      // folded equal but raw differ → accent
      if (foldToken(g) === foldToken(w)) {
        return [{ type: 'accent_spelling', words: [g] }];
      }
      return null;
    }
    return null;
  }

  // One extra or one missing token that is plural -s on a noun
  if (Math.abs(got.length - want.length) === 1) {
    // Try alignment: one insert/delete of polite already handled
    const sub = singlePluralOrAgreementInsert(got, want, gotFold, wantFold);
    if (sub) return sub;
  }

  return null;
}

function isPoliteTokenRun(tokens: string[]): boolean {
  const joined = tokens.map(foldToken).join(' ');
  if (POLITE.test(joined)) return true;
  if (tokens.length === 1 && (JA.test(tokens[0]!) || foldToken(tokens[0]!) === 'ja')) {
    return true;
  }
  // "por" + "favor" as two tokens
  if (
    tokens.length === 2 &&
    foldToken(tokens[0]!) === 'por' &&
    foldToken(tokens[1]!) === 'favor'
  ) {
    return true;
  }
  if (
    tokens.length === 3 &&
    foldToken(tokens[0]!) === 'se' &&
    foldToken(tokens[1]!) === 'faz' &&
    foldToken(tokens[2]!) === 'favor'
  ) {
    return true;
  }
  return false;
}

function missingOnlyPoliteOrJa(
  gotFold: string[],
  wantFold: string[],
  _got: string[],
  want: string[],
): ScoreError[] | null {
  // want = got + trailing polite / já (or polite in the middle as last diff)
  if (wantFold.length <= gotFold.length) return null;
  // All got tokens appear in order in want
  let gi = 0;
  const missing: string[] = [];
  for (let wi = 0; wi < wantFold.length; wi++) {
    if (gi < gotFold.length && wantFold[wi] === gotFold[gi]) {
      gi += 1;
    } else {
      missing.push(want[wi]!);
    }
  }
  if (gi !== gotFold.length) return null;
  if (missing.length === 0 || missing.length > 3) return null;
  if (!isPoliteTokenRun(missing)) return null;
  // Missing já is still small_word; por favor / se faz favor → courtesy tip
  if (missing.length === 1 && JA.test(missing[0]!)) {
    return [{ type: 'small_word', words: missing }];
  }
  return [{ type: 'courtesy_missing', words: missing }];
}

/** Stems where obrigado is content of the target (fine_thanks), not a tip. */
function isFineThanksStem(tokensWithoutObrigado: string[]): boolean {
  const s = tokensWithoutObrigado.join(' ');
  return (
    s === 'tudo bem' ||
    s === 'estou bem' ||
    s === 'bem' ||
    s === 'eu estou bem'
  );
}

function missingOnlyObrigado(
  gotFold: string[],
  wantFold: string[],
  testedItemIds?: string[],
): ScoreError[] | null {
  const thanksIsTarget = testedItemIds?.some((id) =>
    /thank|obrigad|ok_thanks|fine_thanks|im_fine/i.test(id),
  );
  if (wantFold.length !== gotFold.length + 1) return null;
  let gi = 0;
  let missing: string | null = null;
  const without: string[] = [];
  for (let wi = 0; wi < wantFold.length; wi++) {
    if (gi < gotFold.length && wantFold[wi] === gotFold[gi]) {
      without.push(wantFold[wi]!);
      gi += 1;
    } else if (!missing) {
      missing = wantFold[wi]!;
    } else {
      return null;
    }
  }
  if (gi !== gotFold.length || !missing) return null;
  if (!OBRIGAD.test(missing)) return null;
  // Content of fine_thanks → missing_part (−15); else tip when not the tested item
  if (thanksIsTarget || isFineThanksStem(without)) {
    return [{ type: 'missing_part', words: [missing] }];
  }
  return [{ type: 'courtesy_missing', words: [missing] }];
}

const GREETING =
  /^(bom dia|boa tarde|boa noite|ola|olá)$/i;

function isGreetingRun(tokens: string[]): boolean {
  const joined = tokens.map(foldToken).join(' ');
  if (GREETING.test(joined)) return true;
  if (
    tokens.length === 2 &&
    (foldToken(tokens[0]!) === 'bom' || foldToken(tokens[0]!) === 'boa') &&
    ['dia', 'tarde', 'noite'].includes(foldToken(tokens[1]!))
  ) {
    return true;
  }
  return false;
}

/** Leading greeting in accepted but missing in transcript; rest matches. */
function missingOnlyLeadingGreeting(
  gotFold: string[],
  wantFold: string[],
  want: string[],
): ScoreError[] | null {
  if (wantFold.length <= gotFold.length) return null;
  // Find a greeting prefix in want
  for (let len = 1; len <= 3 && len < wantFold.length; len++) {
    const prefix = want.slice(0, len);
    if (!isGreetingRun(prefix)) continue;
    const restWant = wantFold.slice(len);
    if (
      restWant.length === gotFold.length &&
      restWant.every((t, i) => t === gotFold[i])
    ) {
      return [{ type: 'courtesy_missing', words: prefix }];
    }
  }
  return null;
}

function singlePluralOrAgreementInsert(
  got: string[],
  want: string[],
  gotFold: string[],
  wantFold: string[],
): ScoreError[] | null {
  // Find single index where tokens diverge by agreement/plural on same stem
  if (got.length === want.length - 1) {
    // one token missing in got — only polite/obrigado handled elsewhere
    return null;
  }
  if (got.length === want.length + 1) {
    return null;
  }
  // Same length already handled
  // Different length with one substitution of plural form via align:
  // e.g. got [queria, laranja, por, favor] want [queria, laranjas, por, favor]
  if (got.length === want.length) return null;

  // Align with one replace of differing plural
  const shorter = got.length < want.length ? got : want;
  const longer = got.length < want.length ? want : got;
  const shortF = got.length < want.length ? gotFold : wantFold;
  const longF = got.length < want.length ? wantFold : gotFold;
  let si = 0;
  let mismatch: { s: string; l: string } | null = null;
  for (let li = 0; li < longF.length; li++) {
    if (si < shortF.length && shortF[si] === longF[li]) {
      si += 1;
    } else if (
      si < shortF.length &&
      pluralStemDiff(shorter[si]!, longer[li]!)
    ) {
      if (mismatch) return null;
      mismatch = { s: shorter[si]!, l: longer[li]! };
      si += 1;
    } else {
      return null;
    }
  }
  if (si !== shortF.length || !mismatch) return null;
  return [{ type: 'agreement', words: [mismatch.s, mismatch.l] }];
}
