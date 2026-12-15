/**
 * Replay answer log → rebuilt stage fields (24 §2.4).
 * Pure core + write helpers. Does not touch card.interval / dueAt on write.
 */

import {
  applyCardRating,
  createItemState,
  tryGraduate,
} from '@/lib/v2/progress/srs';
import {
  applyStageEvidence,
  evidenceKindForQuestionType,
} from '@/lib/v2/progress/stages';
import { isDeckOnlyItem } from '@/lib/v2/progress/deckOnly';
import type { ItemState } from '@/lib/v2/progress/types';

export type ReplayAnswer = {
  local_date: string;
  answer_id: string;
  source: string;
  verdict: string;
  first_try: boolean;
  hint_used: boolean;
  item_ids: string[];
  skill?: string | null;
  lesson_day?: number | null;
  /** From answer payload when source is cards. */
  rating?: 'again' | 'hard' | 'easy' | 'know' | null;
  question_type?: string | null;
};

export type StageTransitionCount = Record<string, number>;

export type RepairItemResult = {
  item_id: string;
  before_stage: number;
  after_stage: number;
  before_stage_at: string | null;
  after_stage_at: string | null;
  changed: boolean;
  /** Card schedule preserved. */
  dueAt_unchanged: boolean;
  interval_unchanged: boolean;
};

function verdictCorrect(verdict: string): boolean {
  return verdict === 'correct' || verdict === 'correct_fixed';
}

function evidenceKindFromAnswer(
  a: ReplayAnswer,
): 'recognition' | 'production' | null {
  if (a.question_type) {
    const k = evidenceKindForQuestionType(a.question_type);
    if (k === 'recognition' || k === 'production') return k;
  }
  const skill = (a.skill ?? '').toLowerCase();
  if (skill === 'speaking' || skill === 'writing') return 'production';
  if (
    skill === 'listening' ||
    skill === 'reading' ||
    skill === 'grammar'
  ) {
    return 'recognition';
  }
  return null;
}

/**
 * Replay one item's answers with R1 stage rules.
 * Simulates card ratings for stage timing; restores interval/dueAt from `preserve`.
 */
export function replayItemStages(opts: {
  user_id: string;
  item_id: string;
  introducedDay?: number;
  answers: ReplayAnswer[];
  deckOnly?: boolean;
  coreLessonIds?: ReadonlySet<string> | null;
  /** Live card schedule — written back unchanged. */
  preserve: {
    interval: number;
    dueAt: string | null;
    masteryLevel?: 'learning' | 'mastered';
    consecutiveCorrect?: number;
    face?: string;
    knowCheckDueAt?: string | null;
  };
}): ItemState {
  const deckOnly =
    opts.deckOnly ??
    isDeckOnlyItem(opts.item_id, opts.coreLessonIds ?? null);

  let state = createItemState({
    user_id: opts.user_id,
    item_id: opts.item_id,
    introducedDay: opts.introducedDay ?? 1,
  });
  // Start with live schedule so early stage-4 checks match calendar reality
  // when answers are sparse; still restored at the end.
  state = {
    ...state,
    card: {
      ...state.card,
      interval: opts.preserve.interval,
      dueAt: opts.preserve.dueAt,
      consecutiveCorrect: opts.preserve.consecutiveCorrect ?? 0,
      face: opts.preserve.face ?? 'recognize',
      knowCheckDueAt: opts.preserve.knowCheckDueAt ?? null,
      masteryLevel: 'learning',
    },
  };

  const sorted = [...opts.answers].sort((a, b) => {
    if (a.local_date !== b.local_date) {
      return a.local_date < b.local_date ? -1 : 1;
    }
    return a.answer_id < b.answer_id ? -1 : 1;
  });

  for (const a of sorted) {
    if (!a.item_ids.includes(opts.item_id)) continue;
    const now = new Date(`${a.local_date}T12:00:00Z`);

    if (a.source === 'micro' && (!a.rating || a.item_ids.length > 1)) {
      state = applyStageEvidence(state, {
        kind: 'seen',
        localDate: a.local_date,
        deckOnly,
        answerId: a.answer_id,
      });
      continue;
    }

    if (a.source === 'cards' || a.rating) {
      const rating = a.rating ?? null;
      if (rating === 'know') {
        state = applyStageEvidence(state, {
          kind: 'know',
          localDate: a.local_date,
          deckOnly,
          answerId: a.answer_id,
        });
        // Know leaves review in live app; keep mastery flag without rewriting schedule.
        state = {
          ...state,
          card: {
            ...state.card,
            masteryLevel: 'mastered',
          },
        };
        continue;
      }
      if (rating === 'again') {
        state = {
          ...state,
          card: applyCardRating(state.card, 'again', now),
        };
        state = applyStageEvidence(state, {
          kind: 'miss',
          localDate: a.local_date,
          fromCard: true,
          deckOnly,
          answerId: a.answer_id,
        });
        continue;
      }
      if (rating === 'hard' || rating === 'easy') {
        const effective =
          a.hint_used && rating === 'easy' ? 'hard' : rating;
        state = {
          ...state,
          card: applyCardRating(state.card, effective, now),
        };
        state = tryGraduate(state, { deckOnly });
        if (!a.hint_used) {
          state = applyStageEvidence(state, {
            kind: 'recognition',
            localDate: a.local_date,
            correct: true,
            firstTry: true,
            fromCard: true,
            hint: false,
            deckOnly,
            answerId: a.answer_id,
          });
        } else {
          state = applyStageEvidence(state, {
            kind: 'seen',
            localDate: a.local_date,
            deckOnly,
            answerId: a.answer_id,
          });
        }
        continue;
      }
    }

    // Lesson / review / convo answers
    if (a.source === 'lesson' || a.source === 'review' || a.source === 'convo') {
      // First touch stamps intro day
      if (!state.stage_at) {
        state = applyStageEvidence(state, {
          kind: 'seen',
          localDate: a.local_date,
          deckOnly,
          answerId: a.answer_id,
        });
      }
    }

    const kind = evidenceKindFromAnswer(a);
    if (!kind) continue;

    if (!verdictCorrect(a.verdict) && a.verdict !== 'near_miss') {
      if (a.verdict === 'wrong') {
        state = applyStageEvidence(state, {
          kind: 'miss',
          localDate: a.local_date,
          deckOnly,
          answerId: a.answer_id,
        });
      }
      continue;
    }

    const situationId =
      kind === 'production' && a.lesson_day != null
        ? `day:${a.lesson_day}`
        : null;

    state = applyStageEvidence(state, {
      kind,
      localDate: a.local_date,
      correct: true,
      firstTry: a.first_try,
      fromCard: false,
      hint: a.hint_used,
      situationId,
      deckOnly,
      answerId: a.answer_id,
    });
  }

  // Restore live schedule; recompute graduation from preserved interval.
  state = {
    ...state,
    card: {
      ...state.card,
      interval: opts.preserve.interval,
      dueAt: opts.preserve.dueAt,
      knowCheckDueAt:
        state.card.masteryLevel === 'mastered' && state.card.knowCheckDueAt
          ? state.card.knowCheckDueAt
          : opts.preserve.knowCheckDueAt ?? null,
    },
  };
  state = tryGraduate(state, { deckOnly });
  // Know path: keep mastered even if situations missing (stage stays ≤3).
  if (
    opts.preserve.masteryLevel === 'mastered' &&
    (state.stage ?? 1) === 3 &&
    state.card.knowCheckDueAt
  ) {
    state = {
      ...state,
      card: { ...state.card, masteryLevel: 'mastered' },
    };
  }

  return state;
}

export function tallyStageTransition(
  counts: StageTransitionCount,
  from: number,
  to: number,
): void {
  if (from === to) return;
  const key = `${from}→${to}`;
  counts[key] = (counts[key] ?? 0) + 1;
}

export function formatTransitionCounts(counts: StageTransitionCount): string {
  const keys = Object.keys(counts).sort();
  if (!keys.length) return 'no stage changes';
  return keys.map((k) => `${k}: ${counts[k]}`).join(' · ');
}

/** Diff helper for dry-run / write reports. */
export function compareRepair(
  before: ItemState,
  after: ItemState,
): RepairItemResult {
  const before_stage = before.stage ?? 1;
  const after_stage = after.stage ?? 1;
  return {
    item_id: after.item_id,
    before_stage,
    after_stage,
    before_stage_at: before.stage_at ?? null,
    after_stage_at: after.stage_at ?? null,
    changed:
      before_stage !== after_stage ||
      (before.stage_at ?? null) !== (after.stage_at ?? null) ||
      (before.first_recognition_at ?? null) !==
        (after.first_recognition_at ?? null) ||
      (before.first_recall_at ?? null) !== (after.first_recall_at ?? null),
    dueAt_unchanged: (before.card.dueAt ?? null) === (after.card.dueAt ?? null),
    interval_unchanged: before.card.interval === after.card.interval,
  };
}

export function answerDocToReplay(doc: {
  local_date?: unknown;
  answer_id?: unknown;
  source?: unknown;
  verdict?: unknown;
  first_try?: unknown;
  hint_used?: unknown;
  tests?: { item_ids?: unknown };
  skill?: unknown;
  lesson_day?: unknown;
  answer?: unknown;
  question_id?: unknown;
}): ReplayAnswer {
  const answer = (doc.answer ?? {}) as Record<string, unknown>;
  const ratingRaw = answer.rating;
  const rating =
    ratingRaw === 'again' ||
    ratingRaw === 'hard' ||
    ratingRaw === 'easy' ||
    ratingRaw === 'know'
      ? ratingRaw
      : null;
  let item_ids: string[] = Array.isArray(doc.tests?.item_ids)
    ? (doc.tests!.item_ids as unknown[]).map(String)
    : [];
  if (!item_ids.length && typeof doc.question_id === 'string') {
    // Card reviews use item_id as question_id.
    if (doc.source === 'cards') item_ids = [String(doc.question_id)];
  }
  return {
    local_date: String(doc.local_date ?? ''),
    answer_id: String(doc.answer_id ?? ''),
    source: String(doc.source ?? ''),
    verdict: String(doc.verdict ?? ''),
    first_try: Boolean(doc.first_try),
    hint_used: Boolean(doc.hint_used),
    item_ids,
    skill: doc.skill != null ? String(doc.skill) : null,
    lesson_day:
      typeof doc.lesson_day === 'number' ? doc.lesson_day : null,
    rating,
    question_type:
      typeof answer.question_type === 'string'
        ? answer.question_type
        : null,
  };
}
