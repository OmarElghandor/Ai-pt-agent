import type { Skill } from '@/lib/v2/content/lesson';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

/** Optional timing / first-try flags accepted on every answer kind (16 §9.2). */
export type AnswerLogMeta = {
  /** Step open → answer, capped server-side at 3 minutes. */
  time_ms?: number;
  /** Client may report whether this was the first try; default true. */
  first_try?: boolean;
};

export type PageAskPayload = {
  kind: 'page_ask';
  answer_id: string;
  day: number;
  page_id: string;
  step_index: number;
  option_index: number;
} & AnswerLogMeta;

export type PageQuizPayload = {
  kind: 'page_quiz';
  answer_id: string;
  day: number;
  page_id: string;
  question_id: string;
  option_index: number;
} & AnswerLogMeta;

export type OpenAnswerPayload = {
  kind: 'open';
  answer_id: string;
  day: number;
  skill: Skill;
  text: string;
  item_id?: string;
  question_id?: string;
  question_type?: string;
  accepted?: string[];
  /** Grammar-breaking near forms (e.g. Chamome) with Egyptian feedback. */
  near_miss?: { tl: string; feedback_eg?: string }[];
  tool_id?: string;
  /** Spoken vs typed — drives accent_spelling weights (22). */
  input_mode?: 'spoken' | 'typed';
  /** Force the shared speech scorer even for non-speaking types. */
  use_score?: boolean;
  /** Egyptian cue / hint for wrong meaning (scorer). */
  task_eg?: string;
  hint_eg?: string;
} & AnswerLogMeta;

export type ClosedSkillPayload = {
  kind: 'closed';
  answer_id: string;
  day: number;
  skill: 'listening' | 'reading' | 'grammar' | 'writing';
  option_index: number;
  correct_index: number;
  item_id?: string;
  question_id?: string;
  question_type?: string;
  tool_id?: string;
} & AnswerLogMeta;

/** Practice beat. Client may send attempt; server ignores it for decisions. */
export type BeatAnswerPayload = {
  kind: 'beat';
  answer_id: string;
  day: number;
  beat_id: string;
  skill: Skill;
  /** Ignored for decisions — server counts per (session, beat_id). */
  attempt?: number;
  answer_source: 'voice' | 'text';
  text?: string;
  option_id?: string;
  switched_to_writing?: boolean;
  session_id?: string;
} & AnswerLogMeta;

/** Conversation rung mirror (09 §3 / T1.12) — also used by convo-review beats (21). */
export type ConvoAnswerPayload = {
  kind: 'convo';
  answer_id: string;
  day: number;
  item_id: string;
  /** Session rung just reached. */
  rung: 'heard' | 'understood' | 'said' | 'assisted';
  session_id?: string;
  question_id?: string;
  /** Learner text for conversation-review attempts (21 §6). */
  text?: string;
} & AnswerLogMeta;

/** Explicit flashcard rating from a custom/official deck session (12 §2.6). */
export type CardReviewPayload = {
  kind: 'card_review';
  answer_id: string;
  day: number;
  item_id: string;
  rating: 'again' | 'hard' | 'easy' | 'know';
  deck_id?: string;
  hint?: boolean;
  /** Work-deck sentence shown this review (0|1). */
  sentence_index?: 0 | 1;
  /** Deck study before due date (21 §6.2) — half interval step. */
  early_review?: boolean;
} & AnswerLogMeta;

/** Role-play correction / «قصدك» stop pair (batch-rp-5). */
export type SceneMistakePayload = {
  kind: 'scene_mistake';
  answer_id: string;
  day: number;
  session_id: string;
  scene_id: string;
  goal_id: string;
  prompt_tl: string;
  learner_tl: string;
  corrected_tl: string;
  wrong: string;
  right: string;
  stopped: boolean;
} & AnswerLogMeta;

/** Free-chat v6 grader error (severity=error only). */
export type ChatMistakePayload = {
  kind: 'chat_mistake';
  answer_id: string;
  day: number;
  session_id: string;
  learner_tl: string;
  corrected_tl: string;
  wrong: string;
  right: string;
  category: string;
  scope: string;
  /** Defaults to free_chat. Session close writes nour_session. */
  source?: 'free_chat' | 'nour_session';
  tool_id?: string;
} & AnswerLogMeta;

/** Finish a micro clip: mark lines seen once and attach to series deck (19 M5). */
export type MicroClipFinishPayload = {
  kind: 'micro_clip_finish';
  answer_id: string;
  day: number;
  clip_id: string;
  item_ids: string[];
  deck_id?: string;
} & AnswerLogMeta;

/** Save one micro line to the learner's private / series deck. */
export type MicroClipSaveLinePayload = {
  kind: 'micro_clip_save_line';
  answer_id: string;
  day: number;
  clip_id: string;
  item_id: string;
  deck_id?: string;
} & AnswerLogMeta;

export type AnswerPayload =
  | PageAskPayload
  | PageQuizPayload
  | OpenAnswerPayload
  | ClosedSkillPayload
  | BeatAnswerPayload
  | ConvoAnswerPayload
  | CardReviewPayload
  | SceneMistakePayload
  | ChatMistakePayload
  | MicroClipFinishPayload
  | MicroClipSaveLinePayload;

const CONVO_RUNGS = new Set([
  'heard',
  'understood',
  'said',
  'assisted',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function intField(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null;
}

function logMeta(body: Record<string, unknown>): AnswerLogMeta {
  const meta: AnswerLogMeta = {};
  if (typeof body.time_ms === 'number' && Number.isFinite(body.time_ms)) {
    meta.time_ms = body.time_ms;
  }
  if (typeof body.first_try === 'boolean') {
    meta.first_try = body.first_try;
  }
  return meta;
}

const SKILLS = new Set([
  'listening',
  'reading',
  'speaking',
  'writing',
  'grammar',
]);
const CLOSED_SKILLS = new Set([
  'listening',
  'reading',
  'grammar',
  'writing',
]);

const CARD_RATINGS = new Set(['again', 'hard', 'easy', 'know']);

export function parseAnswerPayload(body: unknown): AnswerPayload | null {
  if (!isRecord(body)) return null;
  if (!isUuid(body.answer_id)) return null;
  const answer_id = body.answer_id;

  if (body.kind === 'card_review') {
    if (typeof body.item_id !== 'string' || !body.item_id) return null;
    if (typeof body.rating !== 'string' || !CARD_RATINGS.has(body.rating)) {
      return null;
    }
    const day = intField(body.day) ?? 1;
    if (day < 1) return null;
    const sentence_index =
      body.sentence_index === 0 || body.sentence_index === 1
        ? (body.sentence_index as 0 | 1)
        : undefined;
    return {
      kind: 'card_review',
      answer_id,
      day,
      item_id: body.item_id,
      rating: body.rating as CardReviewPayload['rating'],
      deck_id: typeof body.deck_id === 'string' ? body.deck_id : undefined,
      hint: body.hint === true,
      sentence_index,
      early_review: body.early_review === true,
      ...logMeta(body),
    };
  }

  const day = intField(body.day);
  if (day === null || day < 1) return null;

  if (body.kind === 'page_ask') {
    const optionIndex = intField(body.option_index);
    const stepIndex = intField(body.step_index);
    if (optionIndex === null || optionIndex < 0) return null;
    if (stepIndex === null || stepIndex < 0) return null;
    if (typeof body.page_id !== 'string' || !body.page_id) return null;
    return {
      kind: 'page_ask',
      answer_id,
      day,
      page_id: body.page_id,
      step_index: stepIndex,
      option_index: optionIndex,
      ...logMeta(body),
    };
  }

  if (body.kind === 'page_quiz') {
    const optionIndex = intField(body.option_index);
    if (optionIndex === null || optionIndex < 0) return null;
    if (typeof body.page_id !== 'string' || !body.page_id) return null;
    if (typeof body.question_id !== 'string' || !body.question_id) return null;
    return {
      kind: 'page_quiz',
      answer_id,
      day,
      page_id: body.page_id,
      question_id: body.question_id,
      option_index: optionIndex,
      ...logMeta(body),
    };
  }

  if (body.kind === 'closed') {
    const optionIndex = intField(body.option_index);
    const correctIndex = intField(body.correct_index);
    if (optionIndex === null || optionIndex < 0) return null;
    if (correctIndex === null || correctIndex < 0) return null;
    if (typeof body.skill !== 'string' || !CLOSED_SKILLS.has(body.skill)) {
      return null;
    }
    return {
      kind: 'closed',
      answer_id,
      day,
      skill: body.skill as ClosedSkillPayload['skill'],
      option_index: optionIndex,
      correct_index: correctIndex,
      item_id: typeof body.item_id === 'string' ? body.item_id : undefined,
      question_id:
        typeof body.question_id === 'string' ? body.question_id : undefined,
      question_type:
        typeof body.question_type === 'string' ? body.question_type : undefined,
      tool_id: typeof body.tool_id === 'string' ? body.tool_id : undefined,
      ...logMeta(body),
    };
  }

  if (body.kind === 'open') {
    if (typeof body.text !== 'string') return null;
    if (typeof body.skill !== 'string' || !SKILLS.has(body.skill)) return null;
    const accepted = Array.isArray(body.accepted)
      ? body.accepted.filter((a): a is string => typeof a === 'string')
      : undefined;
    const near_miss = Array.isArray(body.near_miss)
      ? body.near_miss
          .filter(
            (n): n is { tl: string; feedback_eg?: string } =>
              isRecord(n) && typeof n.tl === 'string',
          )
          .map((n) => ({
            tl: n.tl,
            feedback_eg:
              typeof n.feedback_eg === 'string' ? n.feedback_eg : undefined,
          }))
      : undefined;
    const input_mode =
      body.input_mode === 'spoken' || body.input_mode === 'typed'
        ? body.input_mode
        : undefined;
    return {
      kind: 'open',
      answer_id,
      day,
      skill: body.skill as OpenAnswerPayload['skill'],
      text: body.text,
      item_id: typeof body.item_id === 'string' ? body.item_id : undefined,
      question_id:
        typeof body.question_id === 'string' ? body.question_id : undefined,
      question_type:
        typeof body.question_type === 'string' ? body.question_type : undefined,
      accepted,
      near_miss,
      tool_id: typeof body.tool_id === 'string' ? body.tool_id : undefined,
      input_mode,
      use_score: body.use_score === true,
      task_eg: typeof body.task_eg === 'string' ? body.task_eg : undefined,
      hint_eg: typeof body.hint_eg === 'string' ? body.hint_eg : undefined,
      ...logMeta(body),
    };
  }

  if (body.kind === 'beat') {
    if (typeof body.beat_id !== 'string' || !body.beat_id) return null;
    if (typeof body.skill !== 'string' || !SKILLS.has(body.skill)) return null;
    if (body.answer_source !== 'voice' && body.answer_source !== 'text') {
      return null;
    }
    return {
      kind: 'beat',
      answer_id,
      day,
      beat_id: body.beat_id,
      skill: body.skill as Skill,
      attempt: intField(body.attempt) ?? undefined,
      answer_source: body.answer_source,
      text: typeof body.text === 'string' ? body.text : undefined,
      option_id: typeof body.option_id === 'string' ? body.option_id : undefined,
      switched_to_writing: body.switched_to_writing === true,
      session_id:
        typeof body.session_id === 'string' ? body.session_id : undefined,
      ...logMeta(body),
    };
  }

  if (body.kind === 'convo') {
    if (typeof body.item_id !== 'string' || !body.item_id) return null;
    if (typeof body.rung !== 'string' || !CONVO_RUNGS.has(body.rung)) {
      return null;
    }
    return {
      kind: 'convo',
      answer_id,
      day,
      item_id: body.item_id,
      rung: body.rung as ConvoAnswerPayload['rung'],
      session_id:
        typeof body.session_id === 'string' ? body.session_id : undefined,
      question_id:
        typeof body.question_id === 'string' ? body.question_id : undefined,
      ...logMeta(body),
    };
  }

  if (body.kind === 'micro_clip_finish') {
    if (typeof body.clip_id !== 'string' || !body.clip_id) return null;
    if (!Array.isArray(body.item_ids)) return null;
    const item_ids = body.item_ids.filter(
      (id): id is string => typeof id === 'string' && id.length > 0,
    );
    if (item_ids.length === 0) return null;
    return {
      kind: 'micro_clip_finish',
      answer_id,
      day,
      clip_id: body.clip_id,
      item_ids,
      deck_id: typeof body.deck_id === 'string' ? body.deck_id : undefined,
      ...logMeta(body),
    };
  }

  if (body.kind === 'micro_clip_save_line') {
    if (typeof body.clip_id !== 'string' || !body.clip_id) return null;
    if (typeof body.item_id !== 'string' || !body.item_id) return null;
    return {
      kind: 'micro_clip_save_line',
      answer_id,
      day,
      clip_id: body.clip_id,
      item_id: body.item_id,
      deck_id: typeof body.deck_id === 'string' ? body.deck_id : undefined,
      ...logMeta(body),
    };
  }

  if (body.kind === 'scene_mistake') {
    const str = (v: unknown) =>
      typeof v === 'string' && v.trim() ? v : null;
    const session_id = str(body.session_id);
    const scene_id = str(body.scene_id);
    const goal_id = str(body.goal_id);
    const prompt_tl = typeof body.prompt_tl === 'string' ? body.prompt_tl : null;
    const learner_tl =
      typeof body.learner_tl === 'string' ? body.learner_tl : null;
    const corrected_tl =
      typeof body.corrected_tl === 'string' ? body.corrected_tl : null;
    const wrong = str(body.wrong);
    const right = str(body.right);
    if (
      !session_id ||
      !scene_id ||
      !goal_id ||
      prompt_tl === null ||
      learner_tl === null ||
      corrected_tl === null ||
      !wrong ||
      !right
    ) {
      return null;
    }
    return {
      kind: 'scene_mistake',
      answer_id,
      day,
      session_id,
      scene_id,
      goal_id,
      prompt_tl,
      learner_tl,
      corrected_tl,
      wrong,
      right,
      stopped: body.stopped === true,
      ...logMeta(body),
    };
  }

  if (body.kind === 'chat_mistake') {
    const str = (v: unknown) =>
      typeof v === 'string' && v.trim() ? v : null;
    const session_id = str(body.session_id);
    const learner_tl =
      typeof body.learner_tl === 'string' ? body.learner_tl : null;
    const corrected_tl =
      typeof body.corrected_tl === 'string' ? body.corrected_tl : null;
    const wrong = str(body.wrong);
    const right = str(body.right);
    const category = str(body.category);
    const scope = str(body.scope);
    if (
      !session_id ||
      learner_tl === null ||
      corrected_tl === null ||
      !wrong ||
      !right ||
      !category ||
      !scope
    ) {
      return null;
    }
    return {
      kind: 'chat_mistake',
      answer_id,
      day,
      session_id,
      learner_tl,
      corrected_tl,
      wrong,
      right,
      category,
      scope,
      ...(body.source === 'nour_session' || body.source === 'free_chat'
        ? { source: body.source }
        : {}),
      ...(typeof body.tool_id === 'string' && body.tool_id.trim()
        ? { tool_id: body.tool_id.trim() }
        : {}),
      ...logMeta(body),
    };
  }

  return null;
}
