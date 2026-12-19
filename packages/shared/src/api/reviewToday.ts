import { z } from 'zod';

/** Empty-session reasons from `lib/v2/practice/reviewEmpty`. */
export const ReviewEmptyReasonSchema = z.enum([
  'current_day_is_1',
  'no_completed_before_current',
  'empty_steps',
]);

export type ReviewEmptyReason = z.infer<typeof ReviewEmptyReasonSchema>;

export const ReviewStepPairSchema = z.object({
  item_id: z.string(),
  skill: z.string(),
});

/** Frozen practice question payload (additive — server may add fields). */
export const ReviewQuestionSchema = z
  .object({
    id: z.string().optional(),
    type: z.string(),
    skill: z.string().optional(),
    prompt_eg: z.string().optional(),
    prompt_tl: z.string().optional(),
    prompt_ar: z.string().optional(),
    hint: z.string().optional(),
    accepted: z.array(z.string()).optional(),
    tiles: z.array(z.string()).optional(),
    answer: z.union([z.number(), z.array(z.number())]).optional(),
    options: z.array(z.unknown()).optional(),
    near_miss: z
      .array(
        z.object({
          tl: z.string(),
          feedback_eg: z.string().optional(),
        }),
      )
      .optional(),
    image_url: z.string().nullable().optional(),
    character: z
      .object({
        name: z.string().optional(),
        tl: z.string().optional(),
      })
      .passthrough()
      .optional(),
    situation_eg: z.string().optional(),
  })
  .passthrough();

export type ReviewTodayQuestion = z.infer<typeof ReviewQuestionSchema>;

export const ReviewStepSchema = z
  .object({
    kind: z.string().optional(),
    lesson_day: z.number(),
    pairs: z.array(ReviewStepPairSchema).default([]),
    slot_reason: z.string().optional(),
    estimated_seconds: z.number().optional(),
    round: z.number().default(1),
    question: ReviewQuestionSchema.nullable().optional(),
    question_id: z.string().nullable().optional(),
    result: z
      .object({ correct: z.boolean().optional() })
      .passthrough()
      .nullable()
      .optional(),
    answer_id: z.string().nullable().optional(),
  })
  .passthrough();

export type ReviewTodayStep = z.infer<typeof ReviewStepSchema>;

/** GET /api/v2/review/today (and week) — session or empty/locked shell. */
export const ReviewTodayResponseSchema = z
  .object({
    local_date: z.string(),
    budget_minutes: z.number().optional(),
    window: z
      .array(
        z.object({
          day: z.number(),
          position: z.number().optional(),
        }),
      )
      .default([]),
    steps: z.array(ReviewStepSchema).default([]),
    rounds_total: z.number().default(1),
    rounds_done: z.number().default(0),
    status: z.enum(['open', 'done']).default('open'),
    resume: z
      .object({
        round: z.number().default(1),
        step: z.number().default(0),
      })
      .default({ round: 1, step: 0 }),
    empty: z.boolean().optional(),
    empty_reason: ReviewEmptyReasonSchema.optional(),
    completed_days: z.array(z.number()).optional(),
    current_day: z.number().optional(),
    learner_name: z.string().optional(),
    kind: z.enum(['day', 'week']).optional(),
    week: z.number().nullable().optional(),
    locked: z.boolean().optional(),
    opens_after_day: z.number().nullable().optional(),
    has_lesson_today: z.boolean().optional(),
    week_counts_before: z
      .object({
        studied: z.number(),
        mastered: z.number(),
        total: z.number(),
      })
      .nullable()
      .optional(),
    week_counts_after: z
      .object({
        studied: z.number(),
        mastered: z.number(),
        total: z.number(),
      })
      .nullable()
      .optional(),
  })
  .passthrough();

export type ReviewTodayResponse = z.infer<typeof ReviewTodayResponseSchema>;

/** Tab-bar peek — never builds a session. */
export const ReviewTodayPeekSchema = z
  .object({
    has_open: z.boolean().optional(),
    empty: z.boolean().optional(),
    status: z.string().optional(),
    current_day: z.number().optional(),
  })
  .passthrough();

export type ReviewTodayPeek = z.infer<typeof ReviewTodayPeekSchema>;
