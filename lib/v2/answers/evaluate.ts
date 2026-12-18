import type { Item } from '@/lib/v2/content/items';
import type { Skill } from '@/lib/v2/content/lesson';
import { gradeAnswer, type GradeResponse } from '@/lib/v2/grader';
import {
  applyCardRating,
  applyImplicitCorrectUse,
  applyImplicitWrongUse,
  applyKnow,
  applyStageEvidence,
  bumpLevelsForSkill,
  bumpSkill,
  coreLessonItemIds,
  createItemState,
  endOfTomorrow,
  isDeckOnlyItem,
  situationId,
  tryGraduate,
  type ItemState,
  type ProgressError,
} from '@/lib/v2/progress';
import {
  weakAfterRepeatedFix,
  weakToolAfterError,
} from '@/lib/v2/progress/weakAreas';
import {
  applyIntensiveCardRating,
  intensiveStepsFromEnv,
} from '@/lib/v2/progress/intensiveLadder';
import { earlyReviewInterval } from '@/lib/v2/decks/deckStudy';
import { isArabicOnly } from './arabicOnly';
import { accentError, classifyMiss } from './classify';
import { matchKnownNearMiss } from './knownNearMiss';
import { matchAnswer } from './match';
import type {
  AnswerPayload,
  CardReviewPayload,
  ConvoAnswerPayload,
  OpenAnswerPayload,
} from './payload';
import {
  scoreAnswer as defaultScoreAnswer,
  type ScoreAnswerOpts,
  type ScoreResult,
} from './score';
import { resolveToolId } from './toolId';

const SPEAKING_Q = new Set([
  'say_it',
  'reply_speak',
  'describe_image_speak',
  'read_aloud',
]);

function shouldUseSpeechScorer(payload: OpenAnswerPayload): boolean {
  if (payload.use_score) return true;
  if (payload.input_mode === 'spoken' || payload.input_mode === 'typed') {
    return true;
  }
  const qt = payload.question_type ?? '';
  return SPEAKING_Q.has(qt);
}

type ScoreFn = (
  req: Parameters<typeof defaultScoreAnswer>[0],
  opts?: ScoreAnswerOpts,
) => Promise<ScoreResult>;

let scoreFn: ScoreFn = defaultScoreAnswer;

/** Test helper — swap the speech scorer. */
export function setEvaluateScoreFn(fn: ScoreFn | null): void {
  scoreFn = fn ?? defaultScoreAnswer;
}

export type AnswerVerdict = {
  ok: true;
  verdict:
    | GradeResponse['verdict']
    | 'correct'
    | 'correct_fixed'
    | 'fits_context'
    | 'wrong'
    | 'arabic_only';
  correct: boolean;
  accent_only: boolean;
  skill?: Skill;
  item_id?: string;
  tool_id?: string;
  errors: ProgressError[];
  called_grader: boolean;
  /** Mutated item state after this answer (caller persists). */
  item_state?: ItemState;
  /** Newly detected weak tool_id, if any. */
  weak_tool_id?: string | null;
  duplicate?: boolean;
  /** Egyptian feedback for near_miss / correct_fixed. */
  feedback_eg?: string;
  /** Shared scorer (22) — never shown to the learner. */
  score?: number;
  corrected_tl?: string;
  score_errors?: { type: string; words?: string[] }[];
  /** Unclear / model fail — do not count as an attempt. */
  not_attempt?: boolean;
  /** When set, handle may mark streak after ≥threshold deck ratings today. */
  deck_session_streak?: { deck_id: string; threshold: number };
};

export type EvaluateContext = {
  user_id: string;
  localDate: string;
  now?: Date;
  /** Client answer_id — recorded on stage moves (16 §6 / E2). */
  answerId?: string;
  /** Existing state for the primary item, if any. */
  itemState?: ItemState | null;
  introducedDay?: number;
  items?: Item[];
  grammarFocusId?: string | null;
  /** For page_ask: whether option_index is the correct option. */
  pageAskCorrect?: boolean;
  pageAskItemId?: string;
  pageToolId?: string | null;
  /** For page_quiz: whether option is correct + tested ids. */
  pageQuizCorrect?: boolean;
  pageQuizItemIds?: string[];
  pageQuizSkill?: Skill;
  /** Prior errors for weak-area detection (last ~10). */
  recentErrors?: ProgressError[];
  /** Active intensive ladder for this item (20 §2.3b). */
  intensiveActive?: boolean;
  intensiveSteps?: number[];
  /** Sentence shown this review (work deck rotation). */
  shown_sentence_index?: 0 | 1;
};

/**
 * Pure evaluation + in-memory progress update.
 * Does not touch Mongo. Never calls grader for closed/accent/arabic_only.
 */
export async function evaluateAnswer(
  payload: AnswerPayload,
  ctx: EvaluateContext,
): Promise<AnswerVerdict> {
  const now = ctx.now ?? new Date();
  const errors: ProgressError[] = [];

  const finish = (partial: Omit<AnswerVerdict, 'ok' | 'errors'> & {
    errors?: ProgressError[];
  }): AnswerVerdict => ({
    ok: true,
    errors: partial.errors ?? errors,
    ...partial,
  });

  if (payload.kind === 'page_ask' || payload.kind === 'page_quiz') {
    const correct =
      payload.kind === 'page_ask'
        ? Boolean(ctx.pageAskCorrect)
        : Boolean(ctx.pageQuizCorrect);
    const itemId =
      payload.kind === 'page_ask'
        ? ctx.pageAskItemId
        : ctx.pageQuizItemIds?.[0];
    const skill: Skill =
      payload.kind === 'page_quiz'
        ? (ctx.pageQuizSkill ?? 'reading')
        : 'reading';
    const tool_id = resolveToolId({
      itemId,
      items: ctx.items,
      grammarFocusId: ctx.grammarFocusId,
      pageToolId: ctx.pageToolId,
    });
    return applyClosedResult({
      correct,
      skill,
      itemId,
      tool_id,
      ctx,
      now,
      day: payload.day,
    });
  }

  if (payload.kind === 'closed') {
    const correct = payload.option_index === payload.correct_index;
    const tool_id =
      payload.tool_id ??
      resolveToolId({
        itemId: payload.item_id,
        items: ctx.items,
        grammarFocusId: ctx.grammarFocusId,
      });
    return applyClosedResult({
      correct,
      skill: payload.skill,
      itemId: payload.item_id,
      tool_id,
      ctx,
      now,
      day: payload.day,
    });
  }

  if (payload.kind === 'card_review') {
    return evaluateCardReview(payload, ctx, now);
  }

  if (payload.kind === 'convo') {
    return evaluateConvoRung(payload, ctx, now);
  }

  if (payload.kind === 'beat') {
    throw new Error('beat answers use evaluateBeat');
  }

  if (payload.kind === 'scene_mistake') {
    throw new Error('scene_mistake answers use processSceneMistake');
  }

  if (payload.kind === 'chat_mistake') {
    throw new Error('chat_mistake answers use handleChatMistake in answers/handle');
  }

  if (
    payload.kind === 'micro_clip_finish' ||
    payload.kind === 'micro_clip_save_line'
  ) {
    throw new Error('micro clip answers use handleMicroClip* in answers/handle');
  }

  // open (narrowed: remaining AnswerPayload member)
  return evaluateOpenAnswer(payload, ctx, now, errors, finish);
}

function evaluateCardReview(
  payload: CardReviewPayload,
  ctx: EvaluateContext,
  now: Date,
): AnswerVerdict {
  let state =
    ctx.itemState ??
    createItemState({
      user_id: ctx.user_id,
      item_id: payload.item_id,
      introducedDay: ctx.introducedDay ?? payload.day,
    });
  state = { ...state, opt_in_card: true };

  const intensive = Boolean(ctx.intensiveActive);
  const steps = ctx.intensiveSteps;

  const ladderSteps = steps ?? intensiveStepsFromEnv();

  if (payload.rating === 'know') {
    if (intensive) {
      state = {
        ...state,
        card: applyIntensiveCardRating(state.card, 'know', now, ladderSteps),
      };
      // No graduation while intensive.
    } else {
      state = applyKnow(state, now, ctx.localDate, payload.answer_id);
    }
  } else {
    const rating =
      payload.hint && payload.rating === 'easy' ? 'hard' : payload.rating;
    if (intensive) {
      state = {
        ...state,
        card: applyIntensiveCardRating(state.card, rating, now, ladderSteps),
      };
      // No graduation while intensive (20 §2.3b).
    } else {
      let nextCard = applyCardRating(state.card, rating, now);
      if (
        payload.early_review &&
        rating !== 'again' &&
        (rating === 'easy' || rating === 'hard')
      ) {
        const shortened = earlyReviewInterval(nextCard.interval);
        const due = new Date(now.getTime());
        due.setUTCDate(due.getUTCDate() + shortened);
        nextCard = {
          ...nextCard,
          interval: shortened,
          dueAt: due.toISOString(),
        };
      }
      state = {
        ...state,
        card: nextCard,
      };
      const deckOnly = isDeckOnlyItem(state.item_id, coreLessonItemIds());
      state = tryGraduate(state, { deckOnly });
    }
    const deckOnly = isDeckOnlyItem(state.item_id, coreLessonItemIds());
    if (rating === 'again') {
      state = applyStageEvidence(state, {
        kind: 'miss',
        localDate: ctx.localDate,
        fromCard: true,
        deckOnly,
        answerId: payload.answer_id,
      });
    } else if (!payload.hint && (rating === 'hard' || rating === 'easy')) {
      // Card recognition; deck-only may advance 2→3 / 3→4 (24 §2.2)
      state = applyStageEvidence(state, {
        kind: 'recognition',
        localDate: ctx.localDate,
        correct: true,
        firstTry: true,
        fromCard: true,
        hint: false,
        deckOnly,
        answerId: payload.answer_id,
      });
    }
  }

  // Mark rated today so other sessions skip this item (20 §2.4).
  // Rotate sentence index when the client/session provided the shown index.
  const shown = ctx.shown_sentence_index;
  const nextIndex =
    shown === 0 || shown === 1 ? ((shown === 0 ? 1 : 0) as 0 | 1) : state.last_sentence_index ?? 0;
  state = {
    ...state,
    lastCardReviewLocalDate: ctx.localDate,
    last_sentence_index: shown === 0 || shown === 1 ? shown : nextIndex,
    card_review_count: (state.card_review_count ?? 0) + 1,
  };

  return {
    ok: true,
    verdict: 'correct',
    correct: payload.rating !== 'again',
    accent_only: false,
    item_id: payload.item_id,
    called_grader: false,
    item_state: state,
    errors: [],
    /** Hint for handle: deck session streak when ≥10 ratings today. */
    /** Layer C week review never counts for streak (25 §4.3). */
    deck_session_streak:
      payload.deck_id &&
      payload.deck_id.length > 0 &&
      !payload.deck_id.startsWith('week:')
        ? { deck_id: payload.deck_id, threshold: 10 }
        : undefined,
  };
}

async function evaluateOpenAnswer(
  payload: OpenAnswerPayload,
  ctx: EvaluateContext,
  now: Date,
  errors: ProgressError[],
  finish: (partial: Omit<AnswerVerdict, 'ok' | 'errors'> & {
    errors?: ProgressError[];
  }) => AnswerVerdict,
): Promise<AnswerVerdict> {
  const skill = payload.skill;
  const tool_id =
    payload.tool_id ??
    resolveToolId({
      itemId: payload.item_id,
      items: ctx.items,
      grammarFocusId: ctx.grammarFocusId,
    });

  if (isArabicOnly(payload.text)) {
    return finish({
      verdict: 'arabic_only',
      correct: false,
      accent_only: false,
      skill,
      item_id: payload.item_id,
      tool_id,
      called_grader: false,
      item_state: ctx.itemState
        ? applyImplicitWrongUse(ctx.itemState, now)
        : undefined,
    });
  }

  const accepted = payload.accepted ?? [];
  if (accepted.length > 0 && shouldUseSpeechScorer(payload)) {
    const scored = await scoreFn({
      transcript: payload.text,
      target: {
        accepted,
        task_eg: payload.task_eg,
        hint_eg: payload.hint_eg,
        tested_item_ids: payload.item_id ? [payload.item_id] : undefined,
      },
      input_mode: payload.input_mode ?? 'typed',
    });

    if (scored.not_attempt || scored.band === 'unclear') {
      return finish({
        verdict: 'unclear',
        correct: false,
        accent_only: false,
        skill,
        item_id: payload.item_id,
        tool_id,
        called_grader: scored.called_model,
        item_state: ctx.itemState ?? undefined,
        feedback_eg: scored.feedback_eg,
        score: scored.score,
        corrected_tl: scored.corrected_tl,
        score_errors: scored.errors,
        not_attempt: true,
      });
    }

    if (scored.band === 'correct' || scored.band === 'correct_fixed') {
      let state = updateStateCorrect({
        ctx,
        itemId: payload.item_id,
        skill,
        day: payload.day,
        now,
      });
      let weak_tool_id: string | null = null;
      // correct_fixed still logs errors so weak spots learn (22 §6)
      if (scored.band === 'correct_fixed' && scored.errors.length) {
        for (const se of scored.errors) {
          errors.push({
            user_id: ctx.user_id,
            item_id: payload.item_id,
            tool_id,
            skill,
            category: 'grammar',
            scope: se.type,
            wrong: payload.text,
            right: scored.corrected_tl ?? accepted[0],
            at: now.toISOString(),
          });
        }
        const recent = [...(ctx.recentErrors ?? []), ...errors];
        weak_tool_id = weakAfterRepeatedFix(recent, now);
        if (state && weak_tool_id) {
          state = {
            ...state,
            weakToolIds: [...new Set([...state.weakToolIds, weak_tool_id])],
          };
        }
      }
      return finish({
        verdict: scored.band,
        correct: true,
        accent_only: false,
        skill,
        item_id: payload.item_id,
        tool_id,
        called_grader: scored.called_model,
        item_state: state,
        weak_tool_id,
        errors,
        feedback_eg: scored.feedback_eg,
        score: scored.score,
        corrected_tl: scored.corrected_tl,
        score_errors: scored.errors,
        not_attempt: false,
      });
    }

    // wrong
    for (const se of scored.errors) {
      errors.push({
        user_id: ctx.user_id,
        item_id: payload.item_id,
        tool_id,
        skill,
        category: 'grammar',
        scope: se.type,
        wrong: payload.text,
        right: scored.corrected_tl ?? accepted[0],
        at: now.toISOString(),
      });
    }
    const recent = [...(ctx.recentErrors ?? []), ...errors];
    const weak = weakToolAfterError(recent);
    let state = ctx.itemState
      ? applyImplicitWrongUse(ctx.itemState, now)
      : undefined;
    if (state) {
      state = applyStageEvidence(state, {
        kind: 'miss',
        localDate: ctx.localDate,
        answerId: ctx.answerId ?? payload.answer_id,
      });
    }
    if (state && weak) {
      state = {
        ...state,
        weakToolIds: [...new Set([...state.weakToolIds, weak])],
      };
    }
    return finish({
      verdict: 'wrong',
      correct: false,
      accent_only: false,
      skill,
      item_id: payload.item_id,
      tool_id,
      called_grader: scored.called_model,
      item_state: state,
      weak_tool_id: weak,
      errors,
      feedback_eg: scored.feedback_eg ?? payload.hint_eg,
      score: scored.score,
      corrected_tl: scored.corrected_tl,
      score_errors: scored.errors,
      not_attempt: false,
    });
  }

  if (accepted.length > 0) {
    const m = matchAnswer(payload.text, accepted);
    if (m.kind === 'exact' || m.kind === 'accent') {
      const accent_only = m.kind === 'accent';
      if (accent_only) {
        errors.push({
          user_id: ctx.user_id,
          item_id: payload.item_id,
          tool_id,
          skill,
          ...accentError({
            answer: payload.text,
            expected: accepted[0]!,
            item_id: payload.item_id,
            tool_id,
          }),
          at: now.toISOString(),
        });
      }
      const state = updateStateCorrect({
        ctx,
        itemId: payload.item_id,
        skill,
        day: payload.day,
        now,
      });
      return finish({
        verdict: 'correct',
        correct: true,
        accent_only,
        skill,
        item_id: payload.item_id,
        tool_id,
        called_grader: false,
        item_state: state,
        errors,
      });
    }

    // Grammar-breaking near_miss (e.g. Chamome vs Chamo-me) before hard wrong
    const nearMissList = payload.near_miss ?? [];
    for (const nm of nearMissList) {
      const m = matchAnswer(payload.text, [nm.tl]);
      if (m.kind === 'exact' || m.kind === 'accent') {
        const recentNm = [...(ctx.recentErrors ?? []), ...errors];
        const weakNm = weakToolAfterError(recentNm);
        const stateNm = ctx.itemState
          ? applyImplicitWrongUse(ctx.itemState, now)
          : undefined;
        return finish({
          verdict: 'near_miss',
          correct: false,
          accent_only: false,
          skill,
          item_id: payload.item_id,
          tool_id,
          called_grader: false,
          item_state: stateNm,
          weak_tool_id: weakNm,
          feedback_eg: nm.feedback_eg,
        });
      }
    }

    // Known near_miss from grammar explain / static taxonomy
    const knownNm = matchKnownNearMiss(payload.text);
    if (knownNm) {
      const recentNm = [...(ctx.recentErrors ?? []), ...errors];
      const weakNm = weakToolAfterError(recentNm);
      const stateNm = ctx.itemState
        ? applyImplicitWrongUse(ctx.itemState, now)
        : undefined;
      return finish({
        verdict: 'near_miss',
        correct: false,
        accent_only: false,
        skill,
        item_id: payload.item_id,
        tool_id,
        called_grader: false,
        item_state: stateNm,
        weak_tool_id: weakNm,
        feedback_eg: knownNm.feedback_eg,
      });
    }

    // miss with accepted list — classify in code, no grader
    const classified = classifyMiss({
      answer: payload.text,
      expected: accepted[0]!,
      item_id: payload.item_id,
      tool_id,
    });
    if (classified) {
      errors.push({
        user_id: ctx.user_id,
        skill,
        ...classified,
        at: now.toISOString(),
      });
    }
    const recent = [...(ctx.recentErrors ?? []), ...errors];
    const weak = weakToolAfterError(recent);
    let state = ctx.itemState
      ? applyImplicitWrongUse(ctx.itemState, now)
      : undefined;
    if (state) {
      state = applyStageEvidence(state, {
        kind: 'miss',
        localDate: ctx.localDate,
        answerId: ctx.answerId ?? payload.answer_id,
      });
    }
    if (state && weak) {
      state = {
        ...state,
        weakToolIds: [...new Set([...state.weakToolIds, weak])],
      };
    }
    return finish({
      verdict: 'wrong',
      correct: false,
      accent_only: false,
      skill,
      item_id: payload.item_id,
      tool_id,
      called_grader: false,
      item_state: state,
      weak_tool_id: weak,
      errors,
    });
  }

  // No accepted list — real grader (Phase 6)
  const graded = await gradeAnswer({
    skill,
    answer: payload.text,
    item_ids: payload.item_id ? [payload.item_id] : [],
    tool_id,
  });
  // unclear never counts as a learner error
  if (graded.verdict === 'unclear') {
    return finish({
      verdict: 'unclear',
      correct: false,
      accent_only: false,
      skill,
      item_id: payload.item_id,
      tool_id,
      called_grader: true,
      item_state: ctx.itemState ?? undefined,
    });
  }
  const correct = graded.verdict === 'correct';
  let state = ctx.itemState ?? undefined;
  if (payload.item_id) {
    if (correct) {
      state = updateStateCorrect({
        ctx,
        itemId: payload.item_id,
        skill,
        day: payload.day,
        now,
      });
    } else if (state && graded.verdict !== 'arabic_only') {
      state = applyImplicitWrongUse(state, now);
      state = applyStageEvidence(state, {
        kind: 'miss',
        localDate: ctx.localDate,
        answerId: ctx.answerId ?? payload.answer_id,
      });
    }
  }
  return finish({
    verdict: graded.verdict,
    correct,
    accent_only: false,
    skill,
    item_id: payload.item_id,
    tool_id,
    called_grader: true,
    item_state: state,
  });
}

function applyClosedResult(opts: {
  correct: boolean;
  skill: Skill;
  itemId?: string;
  tool_id?: string;
  ctx: EvaluateContext;
  now: Date;
  day: number;
}): AnswerVerdict {
  const { correct, skill, itemId, tool_id, ctx, now, day } = opts;
  let state: ItemState | undefined;
  if (itemId) {
    if (correct) {
      state = updateStateCorrect({
        ctx,
        itemId,
        skill,
        day,
        now,
      });
    } else if (ctx.itemState) {
      state = applyImplicitWrongUse(ctx.itemState, now);
      state = applyStageEvidence(state, {
        kind: 'miss',
        localDate: ctx.localDate,
        answerId: ctx.answerId,
      });
    } else {
      state = createItemState({
        user_id: ctx.user_id,
        item_id: itemId,
        introducedDay: ctx.introducedDay ?? day,
      });
      state = applyImplicitWrongUse(state, now);
      state = applyStageEvidence(state, {
        kind: 'miss',
        localDate: ctx.localDate,
        answerId: ctx.answerId,
      });
    }
  }
  return {
    ok: true,
    verdict: correct ? 'correct' : 'wrong',
    correct,
    accent_only: false,
    skill,
    item_id: itemId,
    tool_id,
    called_grader: false,
    item_state: state,
    errors: [],
  };
}

function stageKindForSkill(skill: Skill): 'recognition' | 'production' {
  if (skill === 'listening' || skill === 'reading' || skill === 'grammar') {
    return 'recognition';
  }
  return 'production';
}

function updateStateCorrect(opts: {
  ctx: EvaluateContext;
  itemId?: string;
  skill: Skill;
  day: number;
  now: Date;
}): ItemState | undefined {
  const { ctx, itemId, skill, day, now } = opts;
  if (!itemId) return ctx.itemState ?? undefined;
  let state =
    ctx.itemState ??
    createItemState({
      user_id: ctx.user_id,
      item_id: itemId,
      introducedDay: ctx.introducedDay ?? day,
    });
  state = bumpLevelsForSkill(state, skill, true);
  state = bumpSkill(state, skill, true, now);
  const imp = applyImplicitCorrectUse(state, {
    curriculumDay: day,
    localDate: ctx.localDate,
    now,
  });
  state = tryGraduate(imp.state);
  const kind = stageKindForSkill(skill);
  state = applyStageEvidence(state, {
    kind,
    localDate: ctx.localDate,
    correct: true,
    firstTry: true,
    situationId: kind === 'production' ? situationId(day) : null,
    fromCard: false,
    answerId: ctx.answerId,
  });
  return state;
}

/**
 * Mirror a conversation rung to item levels (09 §3).
 * assisted → understood (reading) + card due tomorrow, never said.
 */
function evaluateConvoRung(
  payload: ConvoAnswerPayload,
  ctx: EvaluateContext,
  now: Date,
): AnswerVerdict {
  const skill: Skill =
    payload.rung === 'heard'
      ? 'listening'
      : payload.rung === 'said'
        ? 'speaking'
        : 'reading';

  let state =
    ctx.itemState ??
    createItemState({
      user_id: ctx.user_id,
      item_id: payload.item_id,
      introducedDay: ctx.introducedDay ?? payload.day,
    });

  state = bumpLevelsForSkill(state, skill, true);
  state = bumpSkill(state, skill, true, now);

  if (payload.rung === 'assisted') {
    // Tomorrow's card — due by end of next local day.
    state = {
      ...state,
      card: {
        ...state.card,
        dueAt: endOfTomorrow(now).toISOString(),
        interval: 0,
        consecutiveCorrect: 0,
        masteryLevel: 'learning',
        face: 'recognize',
        knowCheckDueAt: null,
      },
    };
  } else {
    const imp = applyImplicitCorrectUse(state, {
      curriculumDay: payload.day,
      localDate: ctx.localDate,
      now,
    });
    state = tryGraduate(imp.state);
    const kind =
      payload.rung === 'said' ? 'production' : ('recognition' as const);
    state = applyStageEvidence(state, {
      kind,
      localDate: ctx.localDate,
      correct: true,
      firstTry: true,
      situationId: kind === 'production' ? situationId(payload.day) : null,
      fromCard: false,
      answerId: payload.answer_id,
    });
  }

  return {
    ok: true,
    verdict: 'correct',
    correct: true,
    accent_only: false,
    skill,
    item_id: payload.item_id,
    called_grader: false,
    item_state: state,
    errors: [],
  };
}
