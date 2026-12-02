import { stripPtTags, stripTaskTags } from './parsePtSpans';

export type LearnerGenderLabel = 'male' | 'female' | 'unknown';

/** Parse `gender male|female` from the learner line. */
export function genderFromLearnerLine(learnerLine: string): LearnerGenderLabel {
  const m = learnerLine.match(/\bgender\s+(male|female)\b/i);
  if (!m) return 'unknown';
  return m[1]!.toLowerCase() === 'female' ? 'female' : 'male';
}

/** Feminine address forms — fail when learner is male.
 * Avoid matching masculine «قولّي» (shadda) — only bare «قولي».
 */
const MALE_FAIL_RE =
  /معاكي|إنتي|عايزة|لاحظي|جربي|(?<![^\s\u0600-\u06FF])قولي(?![\u0600-\u06FF])|ارتاحي|تعالي|تعبتيني/;
/** Masculine address forms — avoid matching the feminine variants. */
const FEMALE_FAIL_RE =
  /معاك(?!ي)|(?<![\u0600-\u06FF])إنت(?!ي)|عايز(?!ة)|لاحظ(?!ي)|جرب(?!ي)/;

/**
 * Wrong-gender address forms in Nour's Egyptian (after stripping tags).
 * Returns the matched tokens, or [].
 */
export function findWrongGenderAddress(
  reply: string,
  gender: LearnerGenderLabel,
): string[] {
  if (gender !== 'male' && gender !== 'female') return [];
  const body = stripPtTags(stripTaskTags(reply));
  const re = gender === 'male' ? MALE_FAIL_RE : FEMALE_FAIL_RE;
  const hits = body.match(new RegExp(re, 'g')) ?? [];
  return [...new Set(hits)];
}
