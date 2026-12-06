import type { ScoreError } from '@/lib/v2/answers/score/types';
import type { ConvoBeat, ConvoScene } from '../types';

export type ConvoReviewVerdict =
  | 'correct'
  | 'correct_fixed'
  | 'wrong_meaning'
  | 'gave_answer'
  | 'nudge'
  | 'unclear'
  | 'off_task'
  | 'chat'
  | 'quit';

export type ModelCallKind = 'none' | 'judge' | 'scorer' | 'live';

/** Scoring path when the shared scorer ran (for harness logs). */
export type ConvoScorePath = 'exact' | 'local' | 'cache' | 'llm' | 'unclear';

export type ConvoReviewTurnInput = {
  text: string;
  input_mode: 'spoken' | 'typed';
  /** Learner tapped «خلّصنا» / quit chip. */
  quit?: boolean;
  /** Learner tapped «نكمل المشهد». */
  continue_scene?: boolean;
};

export type ConvoReviewShown = {
  ack_eg?: string;
  fix_line?: string;
  hint_eg?: string;
  repeat_prompt?: boolean;
  given_answer?: string;
  next_line?: string;
  narration_eg?: string;
  character_line?: string;
  chips?: Array<'continue' | 'done'>;
  highlight?: Array<{ word: string; kind: 'fix' | 'ok' }>;
};

export type ConvoReviewTurnResult = {
  verdict: ConvoReviewVerdict;
  score?: number;
  errors: ScoreError[];
  miss_type?: string;
  /** Attempt was logged (not nudge / unclear / off_task / chat). */
  is_attempt: boolean;
  first_try: boolean;
  beat_id: string;
  beat_kind: ConvoBeat['kind'];
  scene_id: string;
  speaker_line?: string;
  learner_answer: string;
  shown: ConvoReviewShown;
  model_calls: ModelCallKind;
  /** Shared scorer path when used. */
  score_path?: ConvoScorePath;
  ms: number;
  /** Session advanced past this beat. */
  advanced: boolean;
  done: boolean;
  next_beat_id?: string;
  scene?: ConvoScene;
};

export type ConvoReviewSessionState = {
  id: string;
  user_id: string;
  local_date: string;
  window_key: string;
  pack_version: string;
  beat_order: string[];
  current_beat_index: number;
  attempts: Record<string, number>;
  slots: Record<string, string>;
  results: Record<string, ConvoReviewVerdict>;
  missed_targets: string[];
  previous_answer: string;
  learner_name: string;
  learner_gender: 'm' | 'f';
  status: 'open' | 'done' | 'building';
  /** Queued comeback beat ids (after misses), injected later. */
  pending_comebacks: string[];
  comebacks_used: string[];
};
