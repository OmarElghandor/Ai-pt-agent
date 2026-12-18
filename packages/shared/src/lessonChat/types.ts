/** Teacher filler types (23-lesson-chat §5.1). */
export const FILLER_TYPES = [
  'open',
  'after_story',
  'hook',
  'bridge',
  'build',
  'notice',
  'use',
  'check_in',
  'react_ok',
  'react_miss',
  'breather',
  'before_rule',
  'before_game',
  'before_replay',
  'before_questions',
  'resume',
  'close',
] as const;

export type FillerType = (typeof FILLER_TYPES)[number];

export type ChatScriptLine = {
  type: FillerType;
  /** Egyptian text; may embed already-introduced Portuguese. */
  eg: string;
  /** Optional pre-recorded audio URL (C2). */
  audio_url?: string;
  /** Optional why line for «يعني إيه؟». */
  why?: string;
};

/** Keyed by transition id, e.g. `before:item:word.cafe`, `after:check:0`. */
export type ChatScript = Record<string, ChatScriptLine | null>;

export type ReplyChipId = 'ok' | 'continue' | 'again' | 'why' | 'another_example';

export type ReplyChip = {
  id: ReplyChipId;
  label: string;
};

export type LessonChatContentKind =
  | 'story'
  | 'story_test'
  | 'item'
  | 'phrase_in_use'
  | 'micro_check'
  | 'breather'
  | 'tip'
  | 'pattern'
  | 'find_image'
  | 'day_question'
  | 'end_summary';

export type TeacherBubble = {
  kind: 'teacher';
  text: string;
  fillerType?: FillerType;
  audio_url?: string;
};

export type LessonChatTurn = {
  /** Stable index in the built sequence. */
  index: number;
  /** Progress step id (same as page mode). */
  stepId: string;
  /** Human step label for the header. */
  stepTitle: string;
  /** Index inside vocab_flow item slides (for mode switch). */
  itemIndex?: number;
  /** Transition key used to look up chat_script. */
  transitionKey: string;
  /** 0–2 teacher bubbles before the content (fillers + rule lines). */
  teacher: TeacherBubble[];
  content: {
    kind: LessonChatContentKind;
    /** Pack page id, item id, question id, etc. */
  } & Record<string, unknown>;
  /** Chips under the content; empty for micro checks / games that self-end. */
  chips: ReplyChip[];
  /** Optional why text for «يعني إيه؟». */
  why?: string;
};

export type LessonChatBuildResult = {
  turns: LessonChatTurn[];
  /** Step ids in order (for the segmented bar). */
  steps: Array<{ id: string; title: string }>;
};
