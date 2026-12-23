import type { FreeThreadStep } from '@/lib/v2/convo/free/nextLine';
import type {
  ConvoGoalState,
  ConvoScene,
} from '@/lib/v2/convo/goals';

export type { FreeThreadStep };
/** @deprecated Legacy v5 tutor thread payload kept optional for stored docs. */
export type TutorThread = Record<string, unknown>;

/** Item ladder rungs (09 §3). */
export type ConvoRung =
  | 'taught'
  | 'heard'
  | 'understood'
  | 'said'
  | 'assisted';

export type ConvoModule = 'lesson' | 'free';

export type ConvoSessionStatus = 'open' | 'done';

/** Lesson-conversation phase (teaching → recap → closing). */
export type ConvoPhase = 'teaching' | 'recap' | 'closing';

export type ConvoExchange = {
  role: 'character' | 'learner';
  tl: string;
};

export type ConvoPendingQuestion = {
  id: string;
  kind: 'choice' | 'open' | 'recap' | 'help';
  item_id: string;
} | null;

/** Last answer frame shown (open + thread). Side channel / help / resume read this. */
export type ConvoPendingFrame = {
  tl: string;
  eg: string;
  chips: string[];
} | null;

export type ConvoHelpLadderState = {
  /** Question currently on the help ladder (empty when idle). */
  question_id: string | null;
  /** 0 = not on ladder; 1–4 = help steps. */
  step: 0 | 1 | 2 | 3 | 4;
  /** Attempts on the current question. */
  attempts: number;
};

export type ConvoSession = {
  id: string;
  user_id: string;
  module: ConvoModule;
  pack_id: string;
  /** Free-chat topic id when module === 'free'. */
  topic_id: string | null;
  /** Character for free chat (from free-topics file). */
  character_id: string | null;
  /** Index into the topic's thread list (Batch 9, legacy). */
  thread_index: number;
  /** Cursor within the current thread (or bridge) — legacy. */
  free_step: FreeThreadStep;
  /** Thread ids already closed this session — legacy. */
  threads_done: string[];
  /** Last authored line id shown (ask / follow-up / bridge) — legacy. */
  last_line_id: string | null;
  /** v3 free-talk goals (status only; definitions reloaded from bank). */
  goals: ConvoGoalState[];
  /** Id of the goal the character is steering toward. */
  current_goal: string | null;
  /** Learner PT turns since current_goal was set / last completed. */
  turns_on_goal: number;
  /** Scene fixed in code (time_of_day must not contradict the character). */
  scene: ConvoScene | null;
  /** When free talk was started from a lesson day (`?day=`). */
  lesson_day: number | null;
  /** v4: topic locked by the router (no per-message reclassification). */
  topic_locked: boolean;
  /** v4: learner curriculum level at session start (dev may override). */
  learner_level: number | null;
  /** v4: above-level topic — use authored `teach` beats. */
  teaching_mode: boolean;
  /**
   * v4: goal id whose teach beat was already shown.
   * Separate from turns_on_goal (escalation must not bump on teach).
   */
  teach_shown_for: string | null;
  /** v4: which goal band is active. */
  goal_tier: 'core' | 'extended' | 'free';
  /** True when the learner used ساعدني أرد on the current question. */
  assisted: boolean;
  /** Consecutive off-topic learner turns (T7.3). */
  off_topic_streak: number;
  /** Lesson pack opened mid free-chat (T7.5); free stays open. */
  paused_for_pack_id: string | null;
  /** Rung per lesson item id. */
  rungs: Record<string, ConvoRung>;
  help_ladder: ConvoHelpLadderState;
  /** 1-based group index. */
  current_group: number;
  /** Recently asked question ids (newest last). */
  candidate_history: string[];
  /** Last ≤3 character/learner exchanges (pt-PT only). */
  last_exchanges: ConvoExchange[];
  pending_question: ConvoPendingQuestion;
  /** Last FRAME/HINT/CHIPS (or authored thread frame) for help + side channel. */
  pending_frame: ConvoPendingFrame;
  facts: string[];
  suggested_words: string[];
  status: ConvoSessionStatus;
  /** teaching → recap (all produced) → closing (recap done). */
  phase: ConvoPhase;
  /** Consecutive correct / near_miss answers. */
  correct_streak: number;
  /** Items that hit the help ladder at least once. */
  struggled: Record<string, boolean>;
  /** Items that reached 🗣 (said) at least once without help. */
  said_once: Record<string, boolean>;
  /** Last ≤3 coach-bank line ids (T1.7). */
  coach_recent_ids: string[];
  /** Recap question ids already answered correctly. */
  recap_done_ids: string[];
  /** Survival button uses this session (Pode repetir? / Mais devagar / Não percebi). */
  survival_used: number;
  /** Learner Portuguese lines this session (Batch 10 خلاص, max 8). */
  learner_lines: string[];
  /** Scene: consecutive misses on the current goal (§3 Step D). */
  scene_misses?: number;
  /** Scene: legacy hint ladder level (0–4); unused in 2026-11-20 help. */
  scene_hint_level?: 0 | 1 | 2 | 3 | 4;
  /** Scene: any suggest was shown on the current goal → assisted on complete. */
  scene_suggest_shown?: boolean;
  /**
   * batch-rp-4: consecutive close-but-wrong answers on the current goal.
   * First → stop; second → accept as assisted.
   */
  scene_close_but_wrong_streak?: number;
  /** Scene: goal ids whose coach_before_eg was shown or dropped. */
  scene_coach_before_consumed?: string[];
  /** Scene: character bubbles since last coach_before shown. */
  scene_char_bubbles_since_coach?: number;
  /** Scene: at least one coach_before was shown this session. */
  scene_coach_ever_shown?: boolean;
  /** Scene bank format when the session was created (reject mismatch on open). */
  scene_format?: 2 | 3;
  /** Format 3: variant counters for ask/react/global/opening/closing arrays. */
  scene_variant_counters?: Record<string, number>;
  /** Recast / free-text correction pairs (Batch 10 + K5). */
  recasts: Array<{ original: string; corrected: string; ar?: string }>;
  /**
   * PT phrase from the free Arabic coach for the learner to practise (G6).
   * Expires after 2 learner PT turns without a match.
   */
  coach_phrase: { phrase: string; turns_left: number } | null;
  /** Open-mode turns this session (E7 fallback rate). */
  open_turns: number;
  /** Open-mode turns that used the fallback bank. */
  open_fallbacks: number;
  /** Last pack correct-reaction tl (rotate; avoid back-to-back). */
  last_pack_reaction_tl?: string | null;
  /**
   * v5 tutor: stack of at most 2 threads (main + one side).
   * Each keeps plan pointer, item moves, and pending point (§3.4 / §4).
   */
  threads: TutorThread[];
  /** Index into `threads` (0 = main, 1 = side). */
  active_thread: number;
  /** Item / rule ids explained this session (max 10, oldest dropped). */
  explained: string[];
  /** Last explain card try — used when learner says «نجرّبها». */
  last_explain_try?: {
    try_eg?: string;
    try_tl?: string;
    sentence_tl?: string;
  } | null;
  /** Free-talk persona (always nour for v5). */
  persona_id: string | null;
  created_at: string;
  updated_at: string;
};

export type ConvoOpeningBubbles = {
  /** Character opening line (free: opening + share + ask in one bubble). */
  character: { tl: string; ar?: string; say?: string; coach_eg?: string };
  /** One Egyptian line that introduces the whole group (Learn). */
  intro_eg?: string;
  /** Group-1 coach intros / free intro_eg (behind «إزاي أفتكرها؟» on mini cards). */
  coach_intros: Array<{ item_id: string; coach_intro_eg: string }>;
  /** Group-1 card item ids. */
  card_ids: string[];
};

/** Payload when reopening mid-conversation (T4.1 / M7). */
export type ConvoReopeningPayload = {
  character_tl: string;
  character_ar?: string;
  pending_question: ConvoPendingQuestion;
  pending_tl: string | null;
  pending_audio_key: string | null;
  /** Restore map pulse to the pending question's node. */
  map_node?: string;
  /** @deprecated M7: no returned_after_break coach. */
  coach?: { id: string; eg: string };
};

export type StartConvoResult = {
  session: ConvoSession;
  opening: ConvoOpeningBubbles;
  /** True when an existing open session was reused. */
  resumed: boolean;
  /** Present when resumed with a pending question (template reopening, no model). */
  reopening?: ConvoReopeningPayload;
};
