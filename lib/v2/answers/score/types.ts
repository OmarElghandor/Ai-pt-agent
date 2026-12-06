export type ScoreInputMode = 'spoken' | 'typed';

export type ScoreErrorType =
  | 'meaning_wrong'
  | 'missing_target'
  | 'wrong_item'
  | 'verb_form'
  | 'missing_part'
  | 'agreement'
  | 'register'
  | 'brazilian'
  | 'word_order'
  | 'small_word'
  | 'extra_wrong_word'
  | 'accent_spelling'
  | 'harmless_extra';

export type ScoreError = {
  type: ScoreErrorType;
  /** Words involved (for logging / highlight). */
  words?: string[];
};

export type ScoreBand = 'correct' | 'correct_fixed' | 'wrong' | 'unclear';

export type ScoreTarget = {
  /** Egyptian task / moment line (for the LLM). */
  task_eg?: string;
  /** Accepted pt-PT answers (fixed target when non-empty). */
  accepted: string[];
  /** When true, corrected_tl need not be ∈ accepted (open slot). */
  open?: boolean;
  tested_item_ids?: string[];
  /** Meaning hint for wrong_item / meaning_wrong / missing_target. */
  hint_eg?: string;
};

export type ScoreRequest = {
  transcript: string;
  target: ScoreTarget;
  input_mode: ScoreInputMode;
  gender?: 'm' | 'f' | null;
  /** Pre-checked unclear (short/silent/artefact/Arabic) — skip scoring. */
  unclear?: boolean;
  unclear_kind?: 'unclear' | 'arabic';
};

/** Which path produced the score (for logs / play harness). */
export type ScorePath = 'exact' | 'local' | 'cache' | 'llm' | 'unclear';

export type ScoreResult = {
  band: ScoreBand;
  /** 0–100; omitted when unclear / model failure. */
  score?: number;
  errors: ScoreError[];
  corrected_tl?: string;
  /** One Egyptian line for the main fix (or ask-PT / unsure). */
  feedback_eg?: string;
  called_model: boolean;
  /** True when not logged as an attempt (unclear / model fail). */
  not_attempt: boolean;
  /** Scoring path used. */
  path?: ScorePath;
};

export const SCORE_ERROR_TYPES: ScoreErrorType[] = [
  'meaning_wrong',
  'missing_target',
  'wrong_item',
  'verb_form',
  'missing_part',
  'agreement',
  'register',
  'brazilian',
  'word_order',
  'small_word',
  'extra_wrong_word',
  'accent_spelling',
  'harmless_extra',
];

export const UNSURE_EG = 'مش متأكد، جرّب تاني';
