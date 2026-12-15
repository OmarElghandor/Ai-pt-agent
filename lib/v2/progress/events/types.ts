import { z } from 'zod';

const resumeSchema = z.object({
  step_id: z.string().min(1),
  page_index: z.number().int().nonnegative().optional(),
  item_index: z.number().int().nonnegative().optional(),
  /** Chat-mode turn index inside the day (23-lesson-chat §7). */
  turn_index: z.number().int().nonnegative().optional(),
});

const base = z.object({
  event_id: z.string().uuid(),
  target_lang: z.string().min(1).default('pt-PT'),
});

export const ProgressEventSchema = z.discriminatedUnion('kind', [
  base.extend({
    kind: z.literal('lesson_opened'),
    day: z.number().int().positive(),
    lesson_version: z.number().int().positive().optional(),
    steps: z
      .array(
        z.object({
          id: z.string().min(1),
          present: z.boolean(),
        }),
      )
      .optional(),
    day_questions_total: z.number().int().nonnegative().optional(),
  }),
  base.extend({
    kind: z.literal('step_done'),
    day: z.number().int().positive(),
    step_id: z.string().min(1),
    resume: resumeSchema.optional(),
  }),
  /** Update lesson resume cursor without marking a step done (chat turn index). */
  base.extend({
    kind: z.literal('resume_set'),
    day: z.number().int().positive(),
    resume: resumeSchema,
  }),
  base.extend({
    kind: z.literal('day_question_answered'),
    day: z.number().int().positive(),
    skill: z.string().optional(),
    first_try_correct: z.boolean().optional(),
    answered_count: z.number().int().positive().optional(),
    total: z.number().int().positive().optional(),
  }),
  base.extend({
    kind: z.literal('lesson_finished'),
    day: z.number().int().positive(),
  }),
  base.extend({
    kind: z.literal('card_rated'),
    item_id: z.string().min(1),
    rating: z.enum(['again', 'hard', 'easy', 'know']),
    hint: z.boolean().optional(),
    local_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }),
  base.extend({
    kind: z.literal('deck_opened'),
    local_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    cards: z
      .array(
        z.object({
          item_id: z.string().min(1),
          slot: z.enum(['recent', 'weak', 'older', 'window', 'maint']),
        }),
      )
      .optional(),
  }),
  base.extend({
    kind: z.literal('problem_session_finished'),
    problem: z.string().min(1),
    questions_answered: z.number().int().nonnegative().default(0),
  }),
  base.extend({
    kind: z.literal('convo_finished'),
    day: z.number().int().positive().optional(),
    said: z.number().int().nonnegative().default(0),
    understood: z.number().int().nonnegative().default(0),
    learner_turns: z.number().int().nonnegative().default(0),
  }),
  base.extend({
    kind: z.literal('active_minutes'),
    minutes: z.number().nonnegative(),
    day: z.number().int().positive().optional(),
  }),
  base.extend({
    kind: z.literal('review_step_answered'),
    local_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    /** day (default) or week review session (23-weekly-home). */
    review_kind: z.enum(['day', 'week']).optional(),
    week: z.number().int().positive().optional(),
    step_index: z.number().int().nonnegative(),
    lesson_day: z.number().int().positive(),
    item_id: z.string().min(1),
    skill: z.string().min(1),
    question_type: z.string().min(1),
    correct: z.boolean(),
    /** Same answer_id as POST /api/v2/answers (for coverage pair linkage). */
    answer_id: z.string().uuid().optional(),
    pairs: z
      .array(
        z.object({
          item_id: z.string().min(1),
          skill: z.string().min(1),
          form: z.string().optional(),
        }),
      )
      .optional(),
  }),
  base.extend({
    kind: z.literal('review_round_done'),
    local_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    review_kind: z.enum(['day', 'week']).optional(),
    week: z.number().int().positive().optional(),
    round: z.number().int().positive(),
  }),
  base.extend({
    kind: z.literal('micro_clip_started'),
    clip_id: z.string().min(1),
  }),
  base.extend({
    kind: z.literal('micro_clip_finished'),
    clip_id: z.string().min(1),
    line_count: z.number().int().nonnegative().optional(),
  }),
  base.extend({
    kind: z.literal('micro_clip_reviewed'),
    clip_id: z.string().min(1),
    line_count: z.number().int().nonnegative().optional(),
  }),
]);

export type ProgressEvent = z.infer<typeof ProgressEventSchema>;

/** Cap active minutes credited per single event (open tab guard). */
export const MAX_ACTIVE_MINUTES_PER_EVENT = 5;
