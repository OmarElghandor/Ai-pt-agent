/**
 * Beat answer checker (21 §4) — exact → accent → scoreAnswer (≥80 pass).
 */
import { scoreAnswer, type ScoreAnswerOpts } from '@/lib/v2/answers/score';
import type { ScoreError, ScoreResult } from '@/lib/v2/answers/score/types';
import {
  spokenExactMatch,
  typedAccentOnlyMatch,
  typedExactMatch,
} from '@/lib/v2/answers/score/normalizeSpoken';
import { ARABIC_COACH_EG, isMostlyArabic } from '@/lib/v2/speech';
import { diffWordsForHighlight } from '@/lib/v2/chat/lesson/diffWords';
import type { ConvoBeat } from '../types';
import type { ConvoReviewVerdict, ModelCallKind } from './types';

const ACKS_M = ['تمام ✓', 'كده ✓', 'صح ✓'];
const ACKS_F = ['تمام ✓', 'كده ✓', 'صح ✓'];

export function pickAck(gender: 'm' | 'f', seed: string): string {
  const list = gender === 'f' ? ACKS_F : ACKS_M;
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h + seed.charCodeAt(i) * (i + 1)) % list.length;
  return list[h] ?? 'تمام ✓';
}

export function looksLikeChat(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  // Egyptian / Arabic chat without being a short PT attempt
  if (isMostlyArabic(t) && t.length > 12) return true;
  if (/امبارح|ماتش|نكمل|خلّصنا|خلصنا/u.test(t)) return true;
  return false;
}

export function looksLikeOffTask(text: string): boolean {
  const t = text.trim();
  if (/يعني\s*إيه|يعني\s*ايه|ما معنى|what does|what is/iu.test(t)) return true;
  if (isMostlyArabic(t) && /\?|؟/.test(t)) return true;
  return false;
}

function mapMissType(errors: ScoreError[]): string | undefined {
  const t = errors[0]?.type;
  if (!t) return undefined;
  if (t === 'agreement') return 'article_gender';
  if (t === 'meaning_wrong' || t === 'wrong_item' || t === 'missing_target') {
    return 'meaning';
  }
  if (t === 'accent_spelling') return 'accent';
  if (t === 'register') return 'politeness';
  return 'form';
}

export type JudgeBeatResult = {
  verdict: ConvoReviewVerdict;
  score?: number;
  errors: ScoreError[];
  miss_type?: string;
  is_attempt: boolean;
  corrected_tl?: string;
  feedback_eg?: string;
  model_calls: ModelCallKind;
  score_path?: ScoreResult['path'];
  highlight?: Array<{ word: string; kind: 'fix' | 'ok' }>;
  matched_accepted?: string;
  slot_value?: string;
  courtesy_tip_eg?: string;
  next_line_fits?: boolean;
};

export async function judgeConvoBeat(opts: {
  beat: ConvoBeat;
  text: string;
  input_mode: 'spoken' | 'typed';
  attempt: number;
  gender: 'm' | 'f';
  packVersion?: string;
  scoreOpts?: ScoreAnswerOpts;
}): Promise<JudgeBeatResult> {
  const text = opts.text.trim();
  const accepted = opts.beat.accepted.map((a) => a.tl);

  if (!text) {
    return {
      verdict: 'unclear',
      errors: [],
      is_attempt: false,
      model_calls: 'none',
      score_path: 'unclear',
      feedback_eg: 'جرّب تاني 🙂',
    };
  }

  if (isMostlyArabic(text) && !looksLikeOffTask(text) && !looksLikeChat(text)) {
    return {
      verdict: 'unclear',
      errors: [],
      is_attempt: false,
      model_calls: 'none',
      score_path: 'unclear',
      feedback_eg: ARABIC_COACH_EG,
    };
  }

  if (looksLikeOffTask(text)) {
    return {
      verdict: 'off_task',
      errors: [],
      is_attempt: false,
      model_calls: 'live',
      feedback_eg: opts.beat.hint_eg || 'سؤال جانبي — نكمّل المشهد',
    };
  }

  if (looksLikeChat(text)) {
    return {
      verdict: 'chat',
      errors: [],
      is_attempt: false,
      model_calls: 'live',
      feedback_eg: 'ههه طيب 🙂',
    };
  }

  // Nudge (wrong greeting etc.) — not an attempt
  for (const n of opts.beat.nudge ?? []) {
    const hit =
      spokenExactMatch(text, [n.tl]) ||
      typedExactMatch(text, [n.tl]) ||
      typedAccentOnlyMatch(text, [n.tl]);
    if (hit) {
      return {
        verdict: 'nudge',
        errors: [],
        is_attempt: false,
        model_calls: 'none',
        feedback_eg: n.note_eg,
      };
    }
  }

  // Exact / accent shortcuts — no model
  const exact =
    opts.input_mode === 'spoken'
      ? spokenExactMatch(text, accepted)
      : typedExactMatch(text, accepted) ?? typedAccentOnlyMatch(text, accepted);

  if (exact) {
    const acc = opts.beat.accepted.find((a) => a.tl === exact);
    return {
      verdict: 'correct',
      score: 100,
      errors: [],
      is_attempt: true,
      model_calls: 'none',
      score_path: 'exact',
      matched_accepted: exact,
      corrected_tl: exact,
      slot_value: acc?.slot_value,
    };
  }

  // Spoken accent-only via typedAccent path
  const accent = typedAccentOnlyMatch(text, accepted);
  if (accent) {
    const acc = opts.beat.accepted.find((a) => a.tl === accent);
    return {
      verdict: 'correct',
      score: 100,
      errors: [],
      is_attempt: true,
      model_calls: 'none',
      score_path: 'exact',
      matched_accepted: accent,
      corrected_tl: accent,
      slot_value: acc?.slot_value,
    };
  }

  const scored: ScoreResult = await scoreAnswer(
    {
      transcript: text,
      target: {
        accepted,
        task_eg: opts.beat.narration_eg || opts.beat.hint_eg,
        hint_eg: opts.beat.hint_eg,
        tested_item_ids: opts.beat.targets
          .map((t) => t.item_id)
          .filter((x): x is string => Boolean(x)),
        open: opts.beat.kind === 'act_open',
        narration_eg: opts.beat.narration_eg,
        character_line_tl: opts.beat.line_tl,
        next_line_tl: opts.beat.next_line,
      },
      input_mode: opts.input_mode,
      gender: opts.gender,
    },
    {
      ...opts.scoreOpts,
      cacheKey:
        opts.scoreOpts?.cacheKey ??
        (opts.packVersion
          ? { beat_id: opts.beat.id, pack_version: opts.packVersion }
          : undefined),
    },
  );

  if (scored.not_attempt || scored.band === 'unclear') {
    return {
      verdict: 'unclear',
      errors: scored.errors,
      is_attempt: false,
      model_calls: scored.called_model ? 'scorer' : 'none',
      score_path: scored.path,
      feedback_eg: scored.feedback_eg ?? ARABIC_COACH_EG,
    };
  }

  const model_calls: ModelCallKind = scored.called_model ? 'scorer' : 'none';

  if (scored.band === 'fits_context') {
    const replyFix =
      scored.corrected_tl &&
      scored.score != null &&
      scored.score < 95 &&
      scored.score >= 80;
    const highlight =
      replyFix && scored.corrected_tl
        ? diffWordsForHighlight(text, scored.corrected_tl).map((d) => ({
            word: d.to,
            kind: 'fix' as const,
          }))
        : undefined;
    return {
      verdict: 'fits_context',
      score: scored.score,
      errors: scored.errors,
      is_attempt: true,
      model_calls,
      score_path: scored.path,
      corrected_tl: replyFix ? scored.corrected_tl : undefined,
      feedback_eg: scored.feedback_eg,
      highlight,
      courtesy_tip_eg: scored.courtesy_tip_eg,
      next_line_fits: scored.next_line_fits ?? true,
    };
  }

  if (scored.band === 'correct' || scored.band === 'correct_fixed') {
    // 22 §4.2: map ONLY scored.band — ≥95 correct (no fix); 80–94 correct_fixed
    const scoringErrors = scored.errors.filter(
      (e) => e.type !== 'courtesy_missing' && e.type !== 'accent_spelling',
    );
    // Courtesy-only → correct (tip), never correct_fixed fix card
    const verdict: ConvoReviewVerdict =
      scored.band === 'correct_fixed' && scoringErrors.length > 0
        ? 'correct_fixed'
        : 'correct';
    const highlight =
      scored.corrected_tl && verdict === 'correct_fixed'
        ? diffWordsForHighlight(text, scored.corrected_tl).map((d) => ({
            word: d.to,
            kind: 'fix' as const,
          }))
        : undefined;
    const matched =
      scored.corrected_tl &&
      accepted.find(
        (a) =>
          a.toLowerCase() === scored.corrected_tl!.toLowerCase() ||
          spokenExactMatch(scored.corrected_tl!, [a]),
      );
    const acc = opts.beat.accepted.find((a) => a.tl === matched);
    return {
      verdict,
      score: scored.score,
      errors: scored.errors,
      miss_type:
        verdict === 'correct_fixed' ? mapMissType(scored.errors) : undefined,
      is_attempt: true,
      model_calls,
      score_path: scored.path,
      corrected_tl:
        verdict === 'correct_fixed'
          ? scored.corrected_tl ?? matched
          : matched ?? scored.corrected_tl,
      feedback_eg: scored.feedback_eg,
      highlight,
      matched_accepted: matched,
      slot_value: acc?.slot_value,
      courtesy_tip_eg: scored.courtesy_tip_eg,
    };
  }

  // Wrong path
  if (opts.attempt >= 1) {
    // Second wrong → gave_answer
    return {
      verdict: 'gave_answer',
      score: scored.score,
      errors: scored.errors,
      miss_type: mapMissType(scored.errors),
      is_attempt: true,
      model_calls,
      score_path: scored.path,
      corrected_tl: accepted[0],
      feedback_eg: opts.beat.hint_eg,
      matched_accepted: accepted[0],
    };
  }

  return {
    verdict: 'wrong_meaning',
    score: scored.score,
    errors: scored.errors,
    miss_type: mapMissType(scored.errors),
    is_attempt: true,
    model_calls,
    score_path: scored.path,
    feedback_eg: scored.feedback_eg || opts.beat.hint_eg,
  };
}
