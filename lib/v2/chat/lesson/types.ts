/** Code-owned free-chat lesson (§3.2c). */

export type ChatLessonItem = {
  tl: string;
  eg: string;
};

/** One accepted pt-PT answer (string shorthand or structured). */
export type AcceptedTlEntry = {
  tl: string;
  /** Exempt from bank content-word checks (accepted, not taught). */
  extra?: boolean;
  /** Show/accept only for this learner gender. */
  gender?: 'm' | 'f';
};

export type AcceptedTl = string | AcceptedTlEntry;

export type ChatLessonTask = {
  /** Egyptian situation + what to say (shown on the task card). */
  eg: string;
  /** 1–6 accepted pt-PT «tu» answers (strings or { tl, extra?, gender? }). */
  accepted_tl: AcceptedTl[];
  /** Indexes into plan.items. */
  item_indexes: number[];
};

export type ChatLessonPlan = {
  topic_eg: string;
  /** Short Egyptian block title (bank / live planner / review). */
  title_eg: string;
  items: ChatLessonItem[];
  tasks: [ChatLessonTask, ChatLessonTask, ChatLessonTask];
  /**
   * Legacy planner field — never used to switch topic.
   * Next blocks use current topic_eg + taught_items.
   */
  suggested_next_topic_eg?: string;
};

export type ChatLessonStep =
  | 'teach'
  | 'task1'
  | 'task2'
  | 'task3'
  | 'done';

export type ChatLessonStatus = 'active' | 'paused' | 'done';

export type ChatLessonVerdict =
  | 'correct'
  | 'correct_fixed'
  /** @deprecated Forced-repeat path; ≥80 now uses correct_fixed and advances (22). */
  | 'correct_form'
  | 'wrong_meaning'
  | 'gave_answer'
  | 'off_task'
  | 'quit'
  | 'new_lesson'
  | 'chat';

export type ChatLessonVerdictSource = 'code' | 'judge' | 'timeout';

/** How a forced `gave_answer` miss was produced. */
export type ChatLessonMissType = 'meaning' | 'form';

export type ChatOffTaskReason =
  | 'question'
  | 'continue'
  | 'gibberish'
  | 'arabic_answer';

export type ChatLeaveChipId = 'continue_lesson' | 'pause_lesson';

export type ChatLeaveChip = {
  id: ChatLeaveChipId;
  label: string;
};

export type ChatLessonTaskResult = {
  task_index: number;
  ok: boolean;
  attempts: number;
  last_verdict?: ChatLessonVerdict;
};

export type ChatLessonRepeat = {
  /** One of the accepted answers to repeat. */
  target_tl: string;
  /** Failed repeat attempts so far (max 2). */
  attempts: number;
  /** Learner line that triggered correct_form. */
  original: string;
  changes: Array<{ from: string; to: string }>;
};

export type ChatLessonState = {
  status: ChatLessonStatus;
  plan: ChatLessonPlan;
  step: ChatLessonStep;
  /** 0..2 while on a task; -1 when done. */
  task_index: number;
  /** Wrong-meaning attempts on the current task (max 2). */
  attempts: number;
  /** Consecutive off_task replies (metrics only). */
  off_task_streak: number;
  /**
   * Consecutive `chat` (outside-lesson) turns with no reset.
   * Resets on continue chip / continue cue / any judged task answer.
   * At 2 → lesson pauses.
   */
  chat_away_streak: number;
  results: ChatLessonTaskResult[];
  /** Cumulative items taught across blocks in this lesson. */
  taught_items: ChatLessonItem[];
  /** Prefetched next block (same topic); discarded on quit / new_lesson. */
  pending_next_plan: ChatLessonPlan | null;
  /** 0-based block index within the continuous lesson. */
  block_index: number;
  /** Topic bank id when this lesson came from the bank (null = live planner). */
  bank_topic_id?: string | null;
  /** Pending «قولها تاني» gate after correct_form. */
  repeat: ChatLessonRepeat | null;
  /** Last verdict (dev panel). */
  last_verdict?: ChatLessonVerdict;
  last_verdict_source?: ChatLessonVerdictSource;
};

export type ChatLessonJudgeResult = {
  verdict: ChatLessonVerdict;
  source: ChatLessonVerdictSource;
  note?: string;
  /** On correct_form / correct_fixed: one of accepted_tl. */
  corrected_tl?: string | null;
  /** Egyptian one-liner for the main fix (22). */
  feedback_eg?: string | null;
  /** Shared scorer number — never shown to the learner. */
  score?: number;
  /** Wall time for this judge call (0 for code match). */
  judge_ms?: number;
  /** On gave_answer: meaning (2× wrong_meaning) or form (2 failed repeats). */
  miss_type?: ChatLessonMissType;
  /** When verdict is off_task — drives the trailer. */
  off_task_reason?: ChatOffTaskReason;
};
