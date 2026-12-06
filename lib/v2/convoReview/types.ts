/** Conversation-review packs (21 §3). Shared content — not user-keyed. */

export type ConvoBeatKind =
  | 'reply'
  | 'act'
  | 'act_open'
  | 'follow_up'
  | 'comeback';

export type ConvoTarget = {
  item_id?: string;
  pattern_id?: string;
  skill: 'speaking' | 'writing' | 'listening';
};

export type ConvoAccepted = {
  /** pt-PT surface; may contain {name} or {drink}. */
  tl: string;
  /** Slot name when this answer fills an open slot. */
  slot?: string;
  /** Slot value bound by this answer (e.g. drink=café). */
  slot_value?: string;
};

export type ConvoNudge = {
  tl: string;
  note_eg: string;
};

export type ConvoBeatRequires = {
  /** Previous answer must include this substring (e.g. «E tu»). */
  previous_includes?: string;
  /** Previous answer must NOT include this (for follow_up when missing). */
  previous_missing?: string;
  /** Slot must be one of these values. */
  slot_in?: string[];
  slot?: string;
};

export type ConvoBeat = {
  id: string;
  scene: string;
  kind: ConvoBeatKind;
  speaker?: string;
  narration_eg?: string;
  line_tl?: string;
  line_ar?: string;
  accepted: ConvoAccepted[];
  accepted_f?: ConvoAccepted[];
  nudge?: ConvoNudge[];
  hint_eg: string;
  help_first_words?: string;
  after_correct_eg?: string;
  next_line?: string;
  targets: ConvoTarget[];
  optional?: boolean;
  requires?: ConvoBeatRequires;
  /** Open slot name for act_open (e.g. drink). */
  slot?: string;
  /** Allowed slot values. */
  slot_values?: string[];
};

export type ConvoScene = {
  id: string;
  title_eg: string;
  place_eg?: string;
  time_eg?: string;
};

export type ConvoPackStatus =
  | 'ready'
  | 'flagged'
  | 'flagged_attempt'
  | 'building'
  | 'draft';

export type ConvoPack = {
  /** Deterministic window key, e.g. "3-2-1". */
  window_key: string;
  /** Lesson days newest-first. */
  window_days: number[];
  version: string;
  status: ConvoPackStatus;
  scenes: ConvoScene[];
  beats: ConvoBeat[];
  /** Comeback beat ids keyed by primary item/pattern id. */
  comebacks?: Record<string, string>;
  warnings?: string[];
};

export type ConvoPackValidationIssue = {
  level: 'fatal' | 'warning';
  code: string;
  message: string;
  beat_id?: string;
};

export type ConvoPackValidationResult = {
  ok: boolean;
  fatals: ConvoPackValidationIssue[];
  warnings: ConvoPackValidationIssue[];
};
