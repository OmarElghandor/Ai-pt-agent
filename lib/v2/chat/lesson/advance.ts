import type { LearnerGenderLabel } from '../genderAddress';
import { preferredAcceptedTl } from './accepted';
import { checkRepeatAgainstTarget, diffWordsForHighlight } from './match';
import { isLessonContinueCue } from './plan';
import type {
  ChatLeaveChip,
  ChatLessonJudgeResult,
  ChatLessonMissType,
  ChatLessonPlan,
  ChatLessonRepeat,
  ChatLessonState,
  ChatLessonStep,
  ChatLessonVerdict,
  ChatOffTaskReason,
} from './types';

export type AdvanceResult = {
  lesson: ChatLessonState;
  /** Tell Nour to give the canonical answer this turn. */
  giveAnswer: boolean;
  /** Canonical answer for the task they just failed (if giveAnswer). */
  giveAnswerTl: string | null;
  /** After this turn, stream as free chat (quit only). */
  freeChat: boolean;
  /** Start a brand-new planner for learner text (topic change). */
  startNewLesson: boolean;
  /** Task 3 finished: roll into next block this same message. */
  needsNextBlock: boolean;
  /** One-line recap of the finished block (with block roll or alone). */
  includeRecap: boolean;
  /** Plan that just finished (for recap trailer). */
  completedPlan: ChatLessonPlan | null;
  /** Show «قولها تاني» card this turn (forced gate when lesson.repeat is set). */
  showRepeatCard: boolean;
  /** Light fix card after correct_fixed — optional, does not gate the next task. */
  showFixCard: boolean;
  /** Payload for the optional fix card (correct_fixed). */
  fixCard: {
    corrected_tl: string;
    feedback_eg?: string | null;
    original: string;
  } | null;
  /** Failed repeat swapped a key word (e.g. esquerda vs direita). */
  repeatMeaningMiss: boolean;
  /** First outside-chat turn: offer leave chips (no task card). */
  offerLeaveChips: boolean;
  /** This turn just paused the lesson (plain free chat, no leave chips). */
  justPaused: boolean;
  /** «نكمل الدرس» after a chat aside — short line + same task card. */
  continueAfterChat: boolean;
  /** Resumed a paused lesson this turn. */
  resumed: boolean;
  /** Forced miss type when giveAnswer / gave_answer. */
  missType: ChatLessonMissType | null;
  /** Failed repeat: learner→target word diffs for the trailer. */
  repeatWordDiffs: Array<{ from: string; to: string }> | null;
  /** When verdict is off_task. */
  offTaskReason: ChatOffTaskReason | null;
};

const EMPTY_ADVANCE = {
  giveAnswer: false,
  giveAnswerTl: null as string | null,
  freeChat: false,
  startNewLesson: false,
  needsNextBlock: false,
  includeRecap: false,
  completedPlan: null as ChatLessonPlan | null,
  showRepeatCard: false,
  showFixCard: false,
  fixCard: null as AdvanceResult['fixCard'],
  repeatMeaningMiss: false,
  offerLeaveChips: false,
  justPaused: false,
  continueAfterChat: false,
  resumed: false,
  missType: null as ChatLessonMissType | null,
  repeatWordDiffs: null as Array<{ from: string; to: string }> | null,
  offTaskReason: null as ChatOffTaskReason | null,
};

export const LEAVE_CHIPS: ChatLeaveChip[] = [
  { id: 'continue_lesson', label: 'نكمل الدرس' },
  { id: 'pause_lesson', label: 'ندردش عادي' },
];

function stepForTaskIndex(i: number): ChatLessonStep {
  if (i === 0) return 'task1';
  if (i === 1) return 'task2';
  return 'task3';
}

function withVerdict(
  lesson: ChatLessonState,
  judge: ChatLessonJudgeResult,
): ChatLessonState {
  return {
    ...lesson,
    last_verdict: judge.verdict,
    last_verdict_source: judge.source,
  };
}

function streakZero(lesson: ChatLessonState): ChatLessonState {
  return { ...lesson, chat_away_streak: 0 };
}

function advanceAfterTaskDone(
  lesson: ChatLessonState,
  judge: ChatLessonJudgeResult,
  opts?: { giveAnswerTl?: string | null; missType?: ChatLessonMissType | null },
): AdvanceResult {
  const taskIndex = lesson.task_index;
  const results = [
    ...lesson.results,
    {
      task_index: taskIndex,
      ok: !opts?.giveAnswerTl,
      attempts: Math.max(1, lesson.attempts),
      last_verdict: judge.verdict,
    },
  ];
  if (taskIndex >= 2) {
    return {
      ...EMPTY_ADVANCE,
      lesson: withVerdict(
        {
          ...streakZero(lesson),
          attempts: 0,
          off_task_streak: 0,
          results,
          repeat: null,
        },
        judge,
      ),
      needsNextBlock: true,
      includeRecap: true,
      completedPlan: lesson.plan,
      giveAnswer: Boolean(opts?.giveAnswerTl),
      giveAnswerTl: opts?.giveAnswerTl ?? null,
      missType: opts?.missType ?? null,
    };
  }
  const next = taskIndex + 1;
  return {
    ...EMPTY_ADVANCE,
    lesson: withVerdict(
      {
        ...streakZero(lesson),
        attempts: 0,
        off_task_streak: 0,
        results,
        task_index: next,
        step: stepForTaskIndex(next),
        repeat: null,
      },
      judge,
    ),
    giveAnswer: Boolean(opts?.giveAnswerTl),
    giveAnswerTl: opts?.giveAnswerTl ?? null,
    missType: opts?.missType ?? null,
  };
}

/** Explicit «ندردش عادي» — pause immediately (lesson stays on session). */
export function pauseLesson(lesson: ChatLessonState): AdvanceResult {
  return {
    ...EMPTY_ADVANCE,
    lesson: withVerdict(
      {
        ...lesson,
        status: 'paused',
        chat_away_streak: 0,
        repeat: null,
      },
      { verdict: 'chat', source: 'code', note: 'pause_chip' },
    ),
    justPaused: true,
  };
}

/** «نكمل الدرس» after a first chat aside — stay active, show task again. */
export function continueAfterChat(lesson: ChatLessonState): AdvanceResult {
  return {
    ...EMPTY_ADVANCE,
    lesson: withVerdict(
      {
        ...streakZero(lesson),
        status: 'active',
      },
      { verdict: 'off_task', source: 'code', note: 'continue_lesson_chip' },
    ),
    continueAfterChat: true,
  };
}

/** Resume a paused lesson at the same block/step (no planner). */
export function resumeLesson(lesson: ChatLessonState): AdvanceResult {
  return {
    ...EMPTY_ADVANCE,
    lesson: withVerdict(
      {
        ...streakZero(lesson),
        status: 'active',
      },
      { verdict: 'off_task', source: 'code', note: 'resume_lesson' },
    ),
    resumed: true,
  };
}

/**
 * Apply a verdict to lesson state.
 * correct + correct_fixed (≥80) advance. Legacy correct_form still forces repeat.
 */
export function advanceLesson(
  lesson: ChatLessonState,
  judge: ChatLessonJudgeResult,
  learnerText = '',
  learnerGender?: LearnerGenderLabel | null,
): AdvanceResult {
  const v: ChatLessonVerdict = judge.verdict;
  const taskAccepted = () =>
    preferredAcceptedTl(
      lesson.plan.tasks[lesson.task_index]?.accepted_tl ?? [],
      learnerGender,
    );

  if (v === 'quit') {
    // Guard: «نكمل» / continue cues are never quit (judge misfires)
    const trimmed = learnerText.trim();
    const cont =
      isLessonContinueCue(trimmed) ||
      /^(تمام|ماشي|أوكي|ok)(?:\s|$)/iu.test(trimmed);
    if (cont) {
      return {
        ...EMPTY_ADVANCE,
        lesson: withVerdict(
          {
            ...streakZero(lesson),
            off_task_streak: lesson.off_task_streak + 1,
          },
          { ...judge, verdict: 'off_task', note: 'continue_not_quit' },
        ),
        showRepeatCard: Boolean(lesson.repeat),
      };
    }
    return {
      ...EMPTY_ADVANCE,
      lesson: withVerdict(
        {
          ...lesson,
          status: 'done',
          step: 'done',
          task_index: -1,
          pending_next_plan: null,
          repeat: null,
          chat_away_streak: 0,
        },
        judge,
      ),
      freeChat: true,
    };
  }

  if (v === 'new_lesson') {
    return {
      ...EMPTY_ADVANCE,
      lesson: withVerdict(
        {
          ...lesson,
          status: 'done',
          step: 'done',
          task_index: -1,
          pending_next_plan: null,
          repeat: null,
          chat_away_streak: 0,
        },
        judge,
      ),
      startNewLesson: true,
    };
  }

  // After leave chips: only a real task answer advances; anything else pauses.
  const afterChips = (lesson.chat_away_streak ?? 0) >= 1;
  if (
    afterChips &&
    v !== 'correct' &&
    v !== 'correct_fixed' &&
    v !== 'correct_form' &&
    v !== 'wrong_meaning'
  ) {
    return {
      ...EMPTY_ADVANCE,
      lesson: withVerdict(
        {
          ...lesson,
          status: 'paused',
          chat_away_streak: 0,
          repeat: null,
        },
        { ...judge, verdict: 'chat', note: judge.note ?? 'second_away_pause' },
      ),
      justPaused: true,
    };
  }

  if (v === 'off_task') {
    return {
      ...EMPTY_ADVANCE,
      lesson: withVerdict(
        {
          ...streakZero(lesson),
          off_task_streak: lesson.off_task_streak + 1,
        },
        judge,
      ),
      showRepeatCard: Boolean(lesson.repeat),
      offTaskReason: judge.off_task_reason ?? 'question',
    };
  }

  if (v === 'chat') {
    return {
      ...EMPTY_ADVANCE,
      lesson: withVerdict(
        {
          ...lesson,
          chat_away_streak: 1,
          off_task_streak: lesson.off_task_streak + 1,
        },
        judge,
      ),
      offerLeaveChips: true,
    };
  }

  if (v === 'correct_fixed') {
    const target = judge.corrected_tl?.trim() || taskAccepted() || '';
    const advanced = advanceAfterTaskDone(
      withVerdict(
        { ...streakZero(lesson), off_task_streak: 0, repeat: null },
        judge,
      ),
      judge,
    );
    return {
      ...advanced,
      showFixCard: Boolean(target),
      showRepeatCard: false,
      fixCard: target
        ? {
            corrected_tl: target,
            feedback_eg: judge.feedback_eg ?? null,
            original: learnerText,
          }
        : null,
    };
  }

  // Legacy forced-repeat path (kept for old fixtures / optional gate)
  if (v === 'correct_form') {
    const target =
      judge.corrected_tl?.trim() || taskAccepted() || '';
    const repeat: ChatLessonRepeat = {
      target_tl: target,
      attempts: 0,
      original: learnerText,
      changes: diffWordsForHighlight(learnerText, target),
    };
    return {
      ...EMPTY_ADVANCE,
      lesson: withVerdict(
        {
          ...streakZero(lesson),
          off_task_streak: 0,
          repeat,
        },
        judge,
      ),
      showRepeatCard: true,
    };
  }

  if (v === 'wrong_meaning') {
    const attempts = lesson.attempts + 1;
    const failedTl = taskAccepted();
    if (attempts >= 2) {
      const gave: ChatLessonJudgeResult = {
        verdict: 'gave_answer',
        source: 'code',
        note: 'wrong_meaning_force',
        corrected_tl: failedTl,
        miss_type: 'meaning',
      };
      return advanceAfterTaskDone(
        withVerdict(
          {
            ...streakZero(lesson),
            attempts,
            off_task_streak: 0,
            repeat: null,
          },
          gave,
        ),
        gave,
        { giveAnswerTl: failedTl, missType: 'meaning' },
      );
    }
    return {
      ...EMPTY_ADVANCE,
      lesson: withVerdict(
        {
          ...streakZero(lesson),
          attempts,
          off_task_streak: 0,
          repeat: null,
        },
        judge,
      ),
    };
  }

  // correct
  return advanceAfterTaskDone(
    withVerdict(
      { ...streakZero(lesson), off_task_streak: 0, repeat: null },
      judge,
    ),
    judge,
  );
}

/**
 * While repeat is pending: check learner against target_tl only.
 * Quit/new_lesson should be detected by the caller before this.
 */
export function advanceRepeat(
  lesson: ChatLessonState,
  learnerText: string,
): AdvanceResult {
  const repeat = lesson.repeat;
  if (!repeat) {
    return { ...EMPTY_ADVANCE, lesson };
  }
  const check = checkRepeatAgainstTarget(learnerText, repeat.target_tl);
  if (check.pass) {
    const fakeJudge: ChatLessonJudgeResult = {
      verdict: 'correct',
      source: 'code',
      note: check.accentOnly ? 'repeat_accent' : 'repeat_ok',
      corrected_tl: repeat.target_tl,
    };
    return advanceAfterTaskDone(
      {
        ...streakZero(lesson),
        repeat: null,
        last_verdict: 'correct',
        last_verdict_source: 'code',
      },
      fakeJudge,
    );
  }

  const attempts = repeat.attempts + 1;
  if (attempts >= 2) {
    const fakeJudge: ChatLessonJudgeResult = {
      verdict: 'gave_answer',
      source: 'code',
      note: 'repeat_force',
      corrected_tl: repeat.target_tl,
      miss_type: 'form',
    };
    return {
      ...advanceAfterTaskDone(
        {
          ...streakZero(lesson),
          repeat: null,
          last_verdict: 'gave_answer',
          last_verdict_source: 'code',
        },
        fakeJudge,
        { giveAnswerTl: repeat.target_tl, missType: 'form' },
      ),
      giveAnswer: true,
      giveAnswerTl: repeat.target_tl,
      missType: 'form',
    };
  }

  const nextRepeat: ChatLessonRepeat = {
    ...repeat,
    attempts,
    original: learnerText,
    changes: check.changes.length
      ? check.changes
      : diffWordsForHighlight(learnerText, repeat.target_tl),
  };
  return {
    ...EMPTY_ADVANCE,
    lesson: {
      ...streakZero(lesson),
      repeat: nextRepeat,
      last_verdict: 'correct_form',
      last_verdict_source: 'code',
    },
    showRepeatCard: true,
    repeatMeaningMiss: check.meaningMiss,
    repeatWordDiffs: nextRepeat.changes,
  };
}

/** Merge block items into taught_items (dedupe by normalized tl). */
export function mergeTaughtItems(
  taught: ChatLessonState['taught_items'],
  blockItems: ChatLessonState['plan']['items'],
): ChatLessonState['taught_items'] {
  const seen = new Set(
    taught.map((it) =>
      it.tl
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .trim(),
    ),
  );
  const out = [...taught];
  for (const it of blockItems) {
    const key = it.tl
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .trim();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(it);
  }
  return out;
}
