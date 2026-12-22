import { generateText, type LanguageModel } from 'ai';
import { extractJson } from '@/lib/generation/claudeClient';
import { getClassifierModel } from '@/lib/model';
import { findBrazilianLeak } from '@/lib/v2/convo/output/checks';
import {
  checkPtScript,
  findForbiddenScript,
} from '@/lib/v2/convo/output/scriptGuard';
import { findBadEgyptianHelperText } from '@/lib/v2/chat/dialectGuard';
import {
  functionWordSets,
  normToken,
} from '@/lib/v2/generation/lesson/functionWords';
import { reportServerWarning } from '@/lib/v2/monitoring/sentryServer';
import { z } from 'zod';

/** 00 §8 taxonomy scopes used in free-text corrections. */
export const FREE_ERROR_TYPES = [
  'grammar/verb_form',
  'grammar/agreement',
  'grammar/sentence_structure',
  'grammar/preposition',
  'vocabulary/forgot_word',
  'vocabulary/wrong_word',
  'vocabulary/brazilian',
  'spelling/accent',
  'spelling/spelling',
  'pronunciation/sound',
] as const;

export type FreeErrorType = (typeof FREE_ERROR_TYPES)[number];

export type FreeTextSeverity = 'none' | 'accent' | 'error';

export type FreeTextChange = { from: string; to: string };

export type FreeTextMainError = {
  from: string;
  to: string;
  type: FreeErrorType;
};

export type FreeTextCorrection = {
  has_error: boolean;
  severity: FreeTextSeverity;
  corrected_tl: string;
  changes: FreeTextChange[];
  main_error: FreeTextMainError | null;
  note_eg: string;
  ar: string;
  meaning_changed?: boolean;
};

export type FreeTextRequest = {
  answer: string;
  character_tl?: string;
  frame_tl?: string;
  frame_chips?: string[];
  level?: string;
  /** Optional model override (free-chat uses `getV2ChatCorrectModel`). */
  model?: LanguageModel;
  /**
   * Free-chat leniency: still surface a card when corrected_tl differs
   * even if note_eg is thin / missing_main_error.
   */
  chatLenient?: boolean;
  /**
   * Code-owned lesson target(s). Prefer correcting toward these
   * (same meaning as the task's accepted answers).
   */
  target_answers?: string[];
  task_eg?: string;
  /** Session harness only. Free talk leaves this unset. */
  onUsage?: (usage: unknown) => void;
  /** Session only. Last Build sentence, used as a correction target. */
  last_build?: string;
};

export type FreeTextGradeResult = {
  correction: FreeTextCorrection;
  raw: string;
  /** How many model calls hit FREE_TEXT_TIMEOUT_MS in this grade. */
  timeouts: number;
  usage?: unknown;
};

const FreeTextChangeSchema = z.object({
  from: z.string(),
  to: z.string(),
});

const FreeTextMainErrorSchema = z.object({
  from: z.string(),
  to: z.string(),
  type: z.enum(FREE_ERROR_TYPES),
});

const FreeTextResponseSchema = z.object({
  has_error: z.boolean(),
  /** Looser than enum so bad values become no-card, not schema-retry. */
  severity: z.string(),
  corrected_tl: z.string().default(''),
  changes: z.array(FreeTextChangeSchema).max(3).default([]),
  main_error: FreeTextMainErrorSchema.nullable().default(null),
  note_eg: z.string().default(''),
  ar: z.string().default(''),
  meaning_changed: z.boolean().optional().default(false),
});

export const FREE_TEXT_TIMEOUT_MS = 10_000;

const VALID_SEVERITIES = new Set(['none', 'accent', 'error']);

export function noFreeTextCorrection(): FreeTextCorrection {
  return {
    has_error: false,
    severity: 'none',
    corrected_tl: '',
    changes: [],
    main_error: null,
    note_eg: '',
    ar: '',
  };
}

/** Fold for equality: accents kept for accent detection; caps/punct/digits soft. */
export function normalizeFreeCompare(text: string): string {
  return text
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const FREE_TEXT_SYSTEM = `You correct one Portuguese (pt-PT, Lisbon) line from an Egyptian A1 adult in a free conversation. Return only JSON.

SCOPE
- Correct ONLY LEARNER_MESSAGE. CONTEXT_NOUR_LAST_PT is context so you understand the chat — never copy it, never merge it, never "fix" it into corrected_tl.
- Keep the learner's person: «eu» stays «eu». Do not rewrite their sentence as «tu» / «viras» / «vais» about themselves.
- Dropping only a subject pronoun (Eu vou → Vou) is NOT an error — severity=none.

IGNORE (never mark as error): capitalisation, missing final punctuation, digits instead of number words (3 = três is fine).

SPELLING AND ACCENTS ARE ALWAYS CORRECTIONS (examples):
- Con → Com
- perciso → preciso
- agua → água
- Nao / nao → Não / não
- Prefer a FRAME_CHIPS / examples form when it is a minimal edit of the learner text.
- Never invent a new phrase (e.g. do not turn «Para aqui» into «Para cá»; prefer «Para comer aqui.» if that is the example).

FIX EVERY MISTAKE in the learner's sentence (spelling, accents, missing words, wrong words) — not just one. Example: «Ola quria um cafe con paste de nata» → «Olá, queria um café com um pastel de nata.»
Minimal means: keep the learner's words and order where they are already correct; do not replace the whole line with a different phrase.

SEVERITY
- none: the line is already fine (or only ignored differences).
- accent: only a missing/wrong accent mark (à/á/é…). Light hint.
- error: wrong conjugation, gender/agreement, missing/wrong preposition or article, wrong word, Brazilian form, spelling, word order that changes meaning.

OUTPUT
- has_error: true when severity is accent or error.
- corrected_tl: the LEARNER_MESSAGE with ALL mistakes fixed. Same length/shape — never Nour's previous line.
- changes: up to 3 {from, to} for the visible diff (the important edits).
- main_error: the single most important {from, to, type}. type must be one of: grammar/verb_form, grammar/agreement, grammar/sentence_structure, grammar/preposition, vocabulary/forgot_word, vocabulary/wrong_word, vocabulary/brazilian, spelling/accent, spelling/spelling, pronunciation/sound. null when none.
- note_eg: 1–2 short lines in Egyptian colloquial Arabic only (no English, no MSA «ذهبت إلى», no Levantine «يصير/شو», no Gulf «وايد», no made-up grammar origins like «من الفعل…»). Portuguese words inline OK. Example: بنقول prefiro مش prefero. For accent: انتبه للعلامة: à only — never explain how a letter sounds, never «تنطق», «همزة», «صوت», pronunciation.
- ar: simple Egyptian meaning of corrected_tl (Egyptian colloquial, not MSA). Use common words (vira → لف/اتجه not ادرس; contigo → وانتَ/وإنتِ not وإياك; fui → رحت not ذهبت). Empty when none.

Never invent a wrong correction. If unsure, severity=none.

Return JSON keys: has_error, severity, corrected_tl, changes, main_error, note_eg, ar.`;

/** Deterministic spelling/accent fixes from FINAL SPEC §3E (always correct). */
const SPELLING_ALWAYS: Array<{ re: RegExp; to: string; note: string }> = [
  {
    re: /\bCon\b/g,
    to: 'Com',
    note: 'بنقول Com مش Con.',
  },
  {
    re: /\bcon\b/g,
    to: 'com',
    note: 'بنقول com مش con.',
  },
  {
    re: /\b[Nn]ao\b/g,
    to: 'Não',
    note: 'انتبه للعلامة: Não',
  },
  {
    re: /\bperciso\b/gi,
    to: 'preciso',
    note: 'بنقول preciso مش perciso.',
  },
  {
    re: /\bagua\b/gi,
    to: 'água',
    note: 'انتبه للعلامة: água',
  },
];

function applyAlwaysSpellingFixes(answer: string): FreeTextCorrection | null {
  let corrected = answer;
  const changes: FreeTextChange[] = [];
  let note = '';
  for (const rule of SPELLING_ALWAYS) {
    if (!rule.re.test(corrected)) continue;
    rule.re.lastIndex = 0;
    const next = corrected.replace(rule.re, rule.to);
    if (next !== corrected) {
      changes.push({ from: answer, to: next });
      corrected = next;
      note = rule.note;
    }
  }
  // «nao como porco» → prefer full example when chips provide it.
  if (/\bnao\s+como\s+porco\b/i.test(answer) || /\bnão\s+como\s+porco\b/i.test(answer)) {
    corrected = 'Não como carne de porco';
    changes.push({ from: answer, to: corrected });
    note = 'بنقول Não como carne de porco.';
  }
  if (!changes.length || normalizeFreeCompare(corrected) === normalizeFreeCompare(answer)) {
    return null;
  }
  // Normalize leading Não casing after replacements.
  corrected = corrected.replace(/^não\b/i, 'Não');
  return {
    has_error: true,
    severity: /água|Não/.test(corrected) && changes.length <= 2 ? 'accent' : 'error',
    corrected_tl: corrected,
    changes: changes.slice(0, 3),
    main_error: {
      from: answer,
      to: corrected,
      type: 'spelling/spelling',
    },
    note_eg: note || 'صحّح الإملاء.',
    ar: '',
  };
}

function buildFreeTextUserMessage(req: FreeTextRequest): string {
  const targets = (req.target_answers ?? []).map((t) => t.trim()).filter(Boolean);
  return [
    `LEVEL: ${req.level ?? 'A1'}`,
    `CONTEXT_NOUR_LAST_PT (do not correct, do not copy into corrected_tl): ${req.character_tl?.trim() || '(none)'}`,
    `FRAME_TL: ${req.frame_tl?.trim() || '(none)'}`,
    `FRAME_CHIPS: ${(req.frame_chips ?? []).join(' | ') || '(none)'}`,
    req.task_eg?.trim()
      ? `LESSON_TASK_EG: ${req.task_eg.trim()}`
      : null,
    targets.length
      ? `LESSON_ACCEPTED_ANSWERS (prefer correcting toward one of these): ${JSON.stringify(targets)}`
      : null,
    req.last_build?.trim()
      ? `LAST_BUILD_SENTENCE (if the learner is trying to say this, correct toward it and do not change the meaning): ${req.last_build.trim()}`
      : null,
    req.last_build?.trim()
      ? 'Return meaning_changed true when the correction would change what the learner meant.'
      : null,
    `LEARNER_MESSAGE (correct ONLY this): ${req.answer.trim()}`,
  ]
    .filter(Boolean)
    .join('\n');
}

const SUBJECT_PRONOUN_RE =
  /^(eu|tu|você|voce|ele|ela|nós|nos|eles|elas)\b\s*/i;

const SECOND_PERSON_RE =
  /\b(tu|você|voce|vais|viras|estás|estas|moras|trabalhas|gostas|queres|podes|tens|fazes|dizes|olhas)\b/i;

const NOTE_ORIGIN_RE = /من\s+الفعل|من\s+preposi|etymolog|from the verb|Also\b|the verb\b/i;
const NOTE_ENGLISH_RE =
  /\b(also|fix|capitalization|capitalisation|the|from|verb|please|wrong|correct|grammar)\b/i;

/** Latin word tokens for compare / bleed checks. */
export function freeTextTokens(text: string): string[] {
  return (text.match(/[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'']*/g) ?? []).map(
    (w) => w.toLowerCase(),
  );
}

/** Classic Levenshtein distance (small strings). */
export function levenshtein(a: string, b: string): number {
  const s = a.toLowerCase();
  const t = b.toLowerCase();
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;
  const prev = new Array<number>(t.length + 1);
  const cur = new Array<number>(t.length + 1);
  for (let j = 0; j <= t.length; j++) prev[j] = j;
  for (let i = 1; i <= s.length; i++) {
    cur[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      cur[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (cur[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + cost,
      );
    }
    for (let j = 0; j <= t.length; j++) prev[j] = cur[j] ?? 0;
  }
  return prev[t.length] ?? 0;
}

function stripLeadingSubjectPronouns(text: string): string {
  let t = text.trim();
  // Strip repeated leading subject pronouns (rare) once is enough for «Eu vou».
  t = t.replace(SUBJECT_PRONOUN_RE, '');
  return t;
}

/** True when the only delta is dropping a leading subject pronoun. */
export function isSubjectPronounOnlyChange(
  answer: string,
  corrected: string,
): boolean {
  const a = normalizeFreeCompare(stripLeadingSubjectPronouns(answer));
  const c = normalizeFreeCompare(stripLeadingSubjectPronouns(corrected));
  if (a !== c) return false;
  // Must actually differ before stripping (otherwise caps/punct already caught).
  return normalizeFreeCompare(answer) !== normalizeFreeCompare(corrected);
}

/** True when corrected is much longer than the learner line. */
export function isCorrectedMuchLonger(
  answer: string,
  corrected: string,
): boolean {
  const aN = freeTextTokens(answer).length;
  const cN = freeTextTokens(corrected).length;
  const limit = Math.max(aN + 4, Math.ceil(aN * 1.6));
  return cN > limit;
}

/**
 * True when corrected_tl pulls content from Nour's line that isn't a
 * near-miss spelling fix of the learner (edit distance ≤ 2).
 */
export function hasNourBleed(
  answer: string,
  corrected: string,
  characterTl: string | undefined,
): boolean {
  const nour = characterTl?.trim();
  if (!nour) return false;
  const learnerSet = new Set(freeTextTokens(answer));
  const nourSet = new Set(freeTextTokens(nour));
  const learnerWords = [...learnerSet];
  for (const w of freeTextTokens(corrected)) {
    if (learnerSet.has(w)) continue;
    if (!nourSet.has(w)) continue;
    // Spelling fix: corrected word is within edit distance 2 of a learner word.
    const nearLearner = learnerWords.some((lw) => levenshtein(w, lw) <= 2);
    if (!nearLearner) return true;
  }
  return false;
}

/**
 * True when corrected_tl adds content words that aren't in the learner's
 * text and aren't a fix of one of their words. Function words (ao / do /
 * da / está / …) may be inserted freely.
 *
 * Matching is 1:1 on content tokens (exact first, then nearest edit
 * distance), so messy spelling / agreement fixes keep the card, while
 * unmatched additions like inventing «lado» drop it.
 */
export function hasInventedContentWords(
  answer: string,
  corrected: string,
): boolean {
  const fw = functionWordSets('pt-PT');
  const allOf = (text: string) =>
    freeTextTokens(text)
      .map((t) => normToken(t))
      .filter(Boolean);
  const contentOf = (text: string) =>
    allOf(text).filter((t) => !fw.tokens.has(t));

  const learnerContent = contentOf(answer);
  const learnerAll = allOf(answer);
  const correctedAll = allOf(corrected);
  const correctedWords = contentOf(corrected);
  const usedLearner = new Set<number>();

  // Same token count → pure substitutions (é→sou). Include learner
  // function-word slots so accent-folded copulas aren't dropped as invented.
  const pool =
    learnerAll.length === correctedAll.length ? learnerAll : learnerContent;

  for (const w of correctedWords) {
    let idx = pool.findIndex((lw, i) => !usedLearner.has(i) && lw === w);
    if (idx < 0) {
      let bestIdx = -1;
      let bestDist = Infinity;
      for (let i = 0; i < pool.length; i++) {
        if (usedLearner.has(i)) continue;
        const d = levenshtein(w, pool[i]!);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      idx = bestIdx;
    }
    if (idx < 0) return true;
    usedLearner.add(idx);
  }
  return false;
}

/** Learner said «eu»; corrected drops eu and rewrites as 2nd person about them. */
export function hasPersonDrift(answer: string, corrected: string): boolean {
  const a = normalizeFreeCompare(answer);
  const c = normalizeFreeCompare(corrected);
  if (!/\beu\b/.test(a)) return false;
  if (/\beu\b/.test(c)) return false;
  return SECOND_PERSON_RE.test(c);
}

/** Clear notes that talk about sounds / pronunciation (keep the card). */
const NOTE_PRONUNCIATION_RE =
  /تنطق|ينطق|نطق|همزة|صوت|pronounc|sounds?\s+like/i;

export function scrubNoteEg(note: string, lenient: boolean): string {
  let noteEg = note
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join('\n');
  if (!noteEg) return '';
  if (NOTE_PRONUNCIATION_RE.test(noteEg)) {
    return '';
  }
  if (lenient && (NOTE_ORIGIN_RE.test(noteEg) || NOTE_ENGLISH_RE.test(noteEg))) {
    return '';
  }
  return noteEg;
}

function resolveGraderModel(req: FreeTextRequest) {
  if (req.model) return req.model;
  const spec = process.env.V2_GRADER_MODEL?.trim();
  void spec;
  return getClassifierModel();
}

export type FreeTextValidation =
  | { ok: true; value: FreeTextCorrection }
  | { ok: false; reason: string };

export type FreeTextValidateOpts = {
  chatLenient?: boolean;
  /** Nour's last Portuguese — used to drop bleed into corrected_tl. */
  character_tl?: string;
};

/**
 * Validate and normalise a free-text correction payload.
 * On failure the caller retries once, then returns no correction.
 */
export function validateFreeTextCorrection(
  raw: unknown,
  originalAnswer: string,
  opts?: FreeTextValidateOpts,
): FreeTextValidation {
  const parsed = FreeTextResponseSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, reason: 'schema' };
  }
  const data = parsed.data;
  const lenient = opts?.chatLenient === true;

  const corrected = data.corrected_tl.trim();
  if (!corrected && data.has_error && data.severity !== 'none') {
    return { ok: false, reason: 'empty_corrected' };
  }

  // Real changes first — needed to coerce bad severity labels.
  const changes = data.changes
    .slice(0, 3)
    .filter((c) => c.from || c.to)
    .filter(
      (c) => normalizeFreeCompare(c.from) !== normalizeFreeCompare(c.to),
    );

  let severity: FreeTextSeverity;
  if (VALID_SEVERITIES.has(data.severity)) {
    severity = data.severity as FreeTextSeverity;
  } else if (
    data.has_error &&
    changes.length > 0 &&
    corrected &&
    normalizeFreeCompare(corrected) !== normalizeFreeCompare(originalAnswer)
  ) {
    // Model returned e.g. "grammar/preposition" — keep card as error.
    severity = 'error';
  } else {
    return { ok: true, value: noFreeTextCorrection() };
  }

  if (!data.has_error || severity === 'none') {
    return { ok: true, value: noFreeTextCorrection() };
  }

  if (!corrected) {
    return { ok: false, reason: 'empty_corrected' };
  }

  if (checkPtScript(corrected)) {
    return { ok: false, reason: 'pt_script' };
  }
  if (findForbiddenScript(corrected)) {
    return { ok: false, reason: 'forbidden_script' };
  }
  if (findBrazilianLeak(corrected)) {
    return { ok: false, reason: 'brazilian' };
  }

  if (normalizeFreeCompare(corrected) === normalizeFreeCompare(originalAnswer)) {
    return { ok: true, value: noFreeTextCorrection() };
  }

  // Subject-pronoun-only (Eu vou → Vou) is not a mistake.
  if (isSubjectPronounOnlyChange(originalAnswer, corrected)) {
    return { ok: true, value: noFreeTextCorrection() };
  }

  // Too long / invented content / Nour bleed / person drift → drop card.
  if (isCorrectedMuchLonger(originalAnswer, corrected)) {
    return { ok: true, value: noFreeTextCorrection() };
  }
  if (hasInventedContentWords(originalAnswer, corrected)) {
    return { ok: true, value: noFreeTextCorrection() };
  }
  if (hasNourBleed(originalAnswer, corrected, opts?.character_tl)) {
    return { ok: true, value: noFreeTextCorrection() };
  }
  if (hasPersonDrift(originalAnswer, corrected)) {
    return { ok: true, value: noFreeTextCorrection() };
  }

  // Empty / no-op changes → no card.
  if (changes.length === 0) {
    return { ok: true, value: noFreeTextCorrection() };
  }

  let noteEg = scrubNoteEg(data.note_eg.trim(), lenient);
  // note_eg may mix Arabic + Latin PT — clear bad scripts, keep the card.
  if (noteEg) {
    const forbidden = findForbiddenScript(noteEg);
    if (forbidden === 'cjk' || forbidden === 'cyrillic' || forbidden) {
      noteEg = '';
    } else if (!/[\u0600-\u06FF]/.test(noteEg)) {
      if (lenient) {
        noteEg = '';
      } else {
        return { ok: false, reason: 'note_not_arabic' };
      }
    }
    // Drop MSA / Levantine / Gulf in Egyptian teacher notes.
    if (noteEg && findBadEgyptianHelperText(noteEg).length) {
      noteEg = '';
    }
  }

  let ar = data.ar.trim();
  if (ar) {
    if (!/[\u0600-\u06FF]/.test(ar)) {
      if (lenient) {
        ar = '';
      } else {
        return { ok: false, reason: 'ar_script' };
      }
    } else {
      const arForbidden = findForbiddenScript(ar);
      if (arForbidden === 'cjk' || arForbidden === 'cyrillic') {
        if (lenient) {
          ar = '';
        } else {
          return { ok: false, reason: 'ar_script' };
        }
      }
      if (ar && findBadEgyptianHelperText(ar).length) {
        ar = '';
      }
    }
  }

  let mainError = data.main_error;
  if (severity === 'error' && !mainError) {
    if (lenient) {
      mainError = {
        from: changes[0]!.from,
        to: changes[0]!.to,
        type: 'spelling/spelling',
      };
    } else {
      return { ok: false, reason: 'missing_main_error' };
    }
  }

  if (severity === 'accent' && mainError) {
    mainError = { ...mainError, type: 'spelling/accent' };
  }
  // Drop no-op main_error too.
  if (
    mainError &&
    normalizeFreeCompare(mainError.from) === normalizeFreeCompare(mainError.to)
  ) {
    mainError = lenient
      ? {
          from: changes[0]!.from,
          to: changes[0]!.to,
          type: severity === 'accent' ? 'spelling/accent' : 'spelling/spelling',
        }
      : mainError;
    if (
      mainError &&
      normalizeFreeCompare(mainError.from) ===
        normalizeFreeCompare(mainError.to)
    ) {
      return { ok: true, value: noFreeTextCorrection() };
    }
  }

  return {
    ok: true,
    value: {
      has_error: true,
      severity,
      corrected_tl: corrected,
      changes,
      main_error: mainError,
      note_eg: noteEg,
      ar,
      ...(data.meaning_changed ? { meaning_changed: true } : {}),
    },
  };
}

/** Parse model text → validated correction (for tests + live). */
export function parseFreeTextCorrection(
  text: string,
  originalAnswer: string,
  opts?: FreeTextValidateOpts,
): FreeTextValidation {
  try {
    const json = extractJson(text);
    return validateFreeTextCorrection(json, originalAnswer, opts);
  } catch {
    return { ok: false, reason: 'json' };
  }
}

/**
 * Why a model payload with has_error became a null card (soft drop).
 * Used for logging flaky free-chat corrections.
 */
export function freeTextSoftDropReason(
  raw: string,
  originalAnswer: string,
  opts?: FreeTextValidateOpts,
): string | null {
  let json: unknown;
  try {
    json = extractJson(raw);
  } catch {
    return 'json';
  }
  if (!json || typeof json !== 'object') return 'json';
  const obj = json as Record<string, unknown>;
  if (obj.has_error !== true) return null;

  const check = validateFreeTextCorrection(json, originalAnswer, opts);
  if (!check.ok) return check.reason;
  if (check.value.has_error) return null;

  const corrected =
    typeof obj.corrected_tl === 'string' ? obj.corrected_tl.trim() : '';
  if (!corrected) return 'empty_corrected';
  if (
    normalizeFreeCompare(corrected) === normalizeFreeCompare(originalAnswer)
  ) {
    return 'same_as_answer';
  }
  if (isSubjectPronounOnlyChange(originalAnswer, corrected)) {
    return 'subject_pronoun_only';
  }
  if (isCorrectedMuchLonger(originalAnswer, corrected)) {
    return 'too_long';
  }
  if (hasInventedContentWords(originalAnswer, corrected)) {
    return 'invented_content';
  }
  if (hasNourBleed(originalAnswer, corrected, opts?.character_tl)) {
    return 'nour_bleed';
  }
  if (hasPersonDrift(originalAnswer, corrected)) {
    return 'person_drift';
  }
  const changes = Array.isArray(obj.changes) ? obj.changes : [];
  if (changes.length === 0) return 'empty_changes';
  return 'soft_drop';
}

function isTimeoutError(err: unknown): boolean {
  return err instanceof Error && err.message === 'free_text_timeout';
}

async function callFreeTextModelOnce(
  req: FreeTextRequest,
  retryReason?: string,
): Promise<string> {
  const prompt = retryReason
    ? `${buildFreeTextUserMessage(req)}\n\nPrevious JSON was invalid (${retryReason}). Return valid JSON only.`
    : buildFreeTextUserMessage(req);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      generateText({
        model: resolveGraderModel(req),
        system: FREE_TEXT_SYSTEM,
        prompt,
        temperature: 0.2,
        maxOutputTokens: 500,
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('free_text_timeout')),
          FREE_TEXT_TIMEOUT_MS,
        );
        timer.unref?.();
      }),
    ]);
    req.onUsage?.(result.usage);
    return (result.text ?? '').trim();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** One call; on timeout retry once. Returns text + timeout count for this attempt chain. */
async function callFreeTextModel(
  req: FreeTextRequest,
  retryReason?: string,
): Promise<{ text: string; timeouts: number; usage: unknown }> {
  let usage: unknown;
  const wrapped: FreeTextRequest = {
    ...req,
    onUsage: (next) => {
      usage = next;
      req.onUsage?.(next);
    },
  };
  try {
    const text = await callFreeTextModelOnce(wrapped, retryReason);
    return { text, timeouts: 0, usage };
  } catch (err) {
    if (!isTimeoutError(err)) throw err;
    try {
      const text = await callFreeTextModelOnce(wrapped, retryReason ?? 'timeout');
      return { text, timeouts: 1, usage };
    } catch (err2) {
      if (isTimeoutError(err2)) {
        return { text: '', timeouts: 2, usage };
      }
      throw err2;
    }
  }
}

/**
 * Pure free-text correction for conversation (K1). No DB writes.
 * 10s timeout (retry once) / invalid → no correction (never a wrong correction).
 */
function preferChipExpansion(
  answer: string,
  always: FreeTextCorrection,
  chips: readonly string[],
): FreeTextCorrection {
  const fixedNorm = normalizeFreeCompare(always.corrected_tl);
  const chipHit = chips.find((c) => {
    const n = normalizeFreeCompare(c);
    return n === fixedNorm || n.includes(fixedNorm) || fixedNorm.includes(n);
  });
  if (chipHit && normalizeFreeCompare(chipHit) !== normalizeFreeCompare(answer)) {
    return {
      ...always,
      corrected_tl: chipHit.trim(),
      changes: [{ from: answer, to: chipHit.trim() }],
      main_error: {
        from: answer,
        to: chipHit.trim(),
        type: 'spelling/spelling',
      },
    };
  }
  return always;
}

export async function gradeFreeTextDetailed(
  req: FreeTextRequest,
): Promise<FreeTextGradeResult> {
  const answer = req.answer.trim();
  if (!answer) {
    return { correction: noFreeTextCorrection(), raw: '', timeouts: 0 };
  }

  const opts: FreeTextValidateOpts = {
    ...(req.chatLenient ? { chatLenient: true } : {}),
    ...(req.character_tl?.trim()
      ? { character_tl: req.character_tl.trim() }
      : {}),
  };

  // Spec §3E / §8.4: spelling table is a fallback only — call the model so
  // every mistake is fixed, not just the first spelling hit (e.g. con→com).
  const alwaysRaw = applyAlwaysSpellingFixes(answer);
  const always = alwaysRaw
    ? preferChipExpansion(answer, alwaysRaw, req.frame_chips ?? [])
    : null;

  if (!req.model && !process.env.DEEPINFRA_API_KEY?.trim()) {
    reportServerWarning(
      'v2_grader_missing_api_key',
      'DEEPINFRA_API_KEY is missing; skipping live free-text grader call and using deterministic fallback.',
      { has_always_fix: Boolean(always) },
    );
    return {
      correction: always ?? noFreeTextCorrection(),
      raw: '',
      timeouts: 0,
    };
  }

  let timeouts = 0;
  let usage: unknown;
  try {
    let call = await callFreeTextModel(req);
    timeouts += call.timeouts;
    usage = call.usage;
    if (!call.text && call.timeouts > 0) {
      return {
        correction: always ?? noFreeTextCorrection(),
        raw: '',
        timeouts,
        usage,
      };
    }
    let raw = call.text;
    let check = parseFreeTextCorrection(raw, answer, opts);
    if (!check.ok) {
      call = await callFreeTextModel(req, check.reason);
      timeouts += call.timeouts;
      usage = call.usage ?? usage;
      raw = call.text;
      check = parseFreeTextCorrection(raw, answer, opts);
    }
    if (check.ok && check.value.has_error) {
      return { correction: check.value, raw, timeouts, usage };
    }
    if (check.ok && !check.value.has_error) {
      return { correction: always ?? check.value, raw, timeouts, usage };
    }
    return {
      correction: always ?? noFreeTextCorrection(),
      raw,
      timeouts,
      usage,
    };
  } catch {
    return {
      correction: always ?? noFreeTextCorrection(),
      raw: '',
      timeouts,
      usage,
    };
  }
}

export async function gradeFreeText(
  req: FreeTextRequest,
): Promise<FreeTextCorrection> {
  const { correction } = await gradeFreeTextDetailed(req);
  return correction;
}

/** Test helper: inject a deterministic correction without a model. */
export type FreeTextGrader = (
  req: FreeTextRequest,
) => Promise<FreeTextCorrection>;

export function createStubFreeTextGrader(
  result: FreeTextCorrection | ((req: FreeTextRequest) => FreeTextCorrection),
): FreeTextGrader & { calls: number; lastReq: FreeTextRequest | null } {
  const state = { calls: 0, lastReq: null as FreeTextRequest | null };
  const fn = (async (req: FreeTextRequest) => {
    state.calls += 1;
    state.lastReq = req;
    return typeof result === 'function' ? result(req) : result;
  }) as FreeTextGrader & {
    calls: number;
    lastReq: FreeTextRequest | null;
  };
  Object.defineProperty(fn, 'calls', { get: () => state.calls });
  Object.defineProperty(fn, 'lastReq', { get: () => state.lastReq });
  return fn;
}
