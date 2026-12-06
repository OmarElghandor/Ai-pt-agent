import type {
  ChatLeaveChip,
  ChatLessonMissType,
  ChatLessonState,
  ChatLessonStep,
  ChatLessonVerdict,
  ChatLessonVerdictSource,
} from './lesson/types';

export type ChatRole = 'user' | 'assistant';

export type ChatMessage = {
  role: ChatRole;
  text: string;
  at: string;
};

export type ChatSessionStatus = 'open' | 'closed';

/** §0: free talk vs custom lessons (lesson engine only in custom). */
export type ChatMode = 'free' | 'custom';

/** Last free-talk explain target — kept for follow-up context. */
export type ChatLastExplained = {
  /** PT word or sentence that was explained. */
  item: string;
  /** Learner's intended Arabic meaning / situation. */
  learner_wanted: string;
};

export type ChatSession = {
  id: string;
  user_id: string;
  status: ChatSessionStatus;
  /** free = كلام حر; custom = دروس مخصصة. */
  mode: ChatMode;
  messages: ChatMessage[];
  /** Learner messages counted toward the daily cap (UTC day). */
  day_key: string;
  day_learner_count: number;
  /** Explain turns that used the teach SKU today (UTC day). */
  day_teach_count: number;
  /** Active code-owned lesson (§3.2c), if any — custom mode only. */
  lesson?: ChatLessonState | null;
  /** Last bank topic (survives quit) so «نكمل» can resume. */
  last_bank_topic_id?: string | null;
  last_bank_block_index?: number | null;
  /** Block-complete filler ids already shown this session (no repeats). */
  used_filler_ids?: string[];
  /**
   * Free-talk: last explained item + learner intent for follow-up turns.
   * Cleared on new session.
   */
  last_explained?: ChatLastExplained | null;
  created_at: string;
  updated_at: string;
};

export type { ChatLessonState };

export type ChatTurnMetrics = {
  ttft_ms: number;
  total_ms: number;
  input_tokens: number | null;
  /** Prompt-cache hits (provider-reported). */
  cached_input_tokens?: number | null;
  /** input_tokens − cached_input_tokens. */
  uncached_input_tokens?: number | null;
  output_tokens: number | null;
  /** Model id actually used for this turn (chat or teach). */
  model: string;
  usd_estimate: number | null;
  /** True when V2_CHAT_TEACH_MODEL routed this turn. */
  teach?: boolean;
  /** Free-talk explanation turn (meaning / rule / why / how-to). */
  explanation?: boolean;
  /** True when teach daily cap forced explain onto V2_CHAT_MODEL. */
  teach_cap_hit?: boolean;
  /**
   * Product teach SKU (`V2_CHAT_TEACH_MODEL` or default Max).
   * Free-talk teach/explain turns only (Max). Lesson reactions use 235B and omit these.
   */
  expected_teach_model?: string;
  /** True when a free-talk teach turn ran on a model other than expected_teach_model. */
  teach_model_mismatch?: boolean;
  /** True when a code lesson task card should show (or legacy `<task>`). */
  task?: boolean;
  /** Learner line sent with the system prompt (dev panel). */
  learner_line?: string;
  /** Code-owned lesson snapshot for UI / acceptance. */
  lesson?: {
    status: ChatLessonState['status'];
    step: ChatLessonStep;
    topic_eg: string;
    task_index: number;
    attempts: number;
    task_eg: string | null;
    accepted_tl: string[];
    verdict?: ChatLessonVerdict;
    verdict_source?: ChatLessonVerdictSource;
    give_answer_tl?: string | null;
    block_index?: number;
    /** Exact instruction trailer sent with this turn (dev panel). */
    trailer?: string | null;
    /** «قولها تاني» card after correct_form. */
    repeat?: {
      target_tl: string;
      attempts: number;
      original: string;
      changes: Array<{ from: string; to: string }>;
    } | null;
    /** Optional fix after correct_fixed (≥80) — does not gate the next task. */
    fix?: {
      corrected_tl: string;
      feedback_eg?: string | null;
      original?: string;
    } | null;
    /** Leave chips under Nour's reply (first `chat` only). */
    chips?: ChatLeaveChip[] | null;
    /** Forced miss type when verdict is gave_answer. */
    miss_type?: ChatLessonMissType | null;
    chat_away_streak?: number;
    /** After a finished 3-task block — UI shows stage card + code filler first. */
    block_complete?: {
      stage: number;
      filler_eg: string;
    } | null;
  };
  /** True while a paused lesson sits on the session (resume chip above input). */
  lesson_paused?: boolean;
  /** Planner latency on lesson-start / block-roll turns (ms). */
  planner_ms?: number | null;
  /** Validated planner plan JSON (teach-start / block-roll). */
  planner_plan?: unknown | null;
  /** Validation reject reasons from planner attempts. */
  planner_rejects?: string[];
  /** Live judge wall time (ms); 0 for code match; null if not judged. */
  judge_ms?: number | null;
  /** Configured judge timeout (ms). */
  judge_timeout_ms?: number | null;
};

export type ChatStreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'status'; message: string }
  /** Egyptian meaning for a PT span/line — emitted during the turn stream. */
  | { type: 'meaning'; tl: string; ar: string }
  | {
      type: 'done';
      reply: string;
      metrics: ChatTurnMetrics;
      session_id: string;
    }
  | { type: 'error'; message: string };
