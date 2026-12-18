import { z } from 'zod';

/** Weeks block on GET /api/v2/me/summary (23-weekly-home §6). */

export const WeekDayDeckStatusSchema = z.enum([
  'locked',
  'open',
  'in_progress',
  'completed',
]);

export const WeekDayDeckSummarySchema = z.object({
  day: z.number().int(),
  seq: z.number().int(),
  status: WeekDayDeckStatusSchema,
  deck_id: z.string(),
  deck_total: z.number().int(),
  deck_studied: z.number().int(),
  deck_mastered: z.number().int(),
  title_tl: z.string(),
  title_ar: z.string(),
  image_key: z.string(),
  is_story: z.boolean(),
  is_light: z.boolean(),
});

export const WeekProgressSummarySchema = z.object({
  number: z.number().int(),
  first: z.number().int(),
  last: z.number().int(),
  first_seq: z.number().int(),
  last_seq: z.number().int(),
  length: z.number().int(),
  lesson_count: z.number().int(),
  lesson_days: z.array(z.number().int()),
  story_day: z.number().int().nullable(),
  light_day: z.number().int().nullable(),
  total: z.number().int(),
  studied: z.number().int(),
  mastered: z.number().int(),
  has_verbs: z.boolean(),
  days: z.array(WeekDayDeckSummarySchema),
});

export const NextWeekSummarySchema = z.object({
  number: z.number().int(),
  first: z.number().int(),
  first_seq: z.number().int(),
  opens_after_day: z.number().int(),
  opens_after_seq: z.number().int(),
  days: z.array(
    z.object({
      day: z.number().int(),
      seq: z.number().int(),
      title_tl: z.string(),
      title_ar: z.string(),
      is_story: z.boolean(),
      is_light: z.boolean(),
    }),
  ),
});

export const WeekReviewSummarySchema = z.object({
  status: z.enum(['locked', 'ready', 'in_progress', 'done']),
  week: z.number().int(),
  opens_after_day: z.number().int().nullable(),
  opens_after_seq: z.number().int().nullable(),
  rounds_done: z.number().int(),
  rounds_total: z.number().int(),
  done_at: z.string().nullable(),
});

export const WeeksSummaryBlockSchema = z.object({
  current_week: z
    .object({
      number: z.number().int(),
      first: z.number().int(),
      last: z.number().int(),
      first_seq: z.number().int(),
      last_seq: z.number().int(),
      length: z.number().int(),
      lesson_count: z.number().int(),
      story_day: z.number().int().nullable(),
      light_day: z.number().int().nullable(),
    })
    .nullable(),
  weeks: z.array(WeekProgressSummarySchema),
  next_week: NextWeekSummarySchema.nullable(),
  week_review: WeekReviewSummarySchema.nullable(),
  replaces_daily: z.boolean().optional(),
});

export type WeeksSummaryBlock = z.infer<typeof WeeksSummaryBlockSchema>;
export type WeekDayDeckSummary = z.infer<typeof WeekDayDeckSummarySchema>;
export type WeekProgressSummary = z.infer<typeof WeekProgressSummarySchema>;

/** Daily-review home card (GET /api/v2/daily-review → home). */
export const DailyReviewHomeRowSchema = z.object({
  slot: z.enum(['morning', 'evening']),
  status: z.enum(['done', 'ready', 'locked']),
  count: z.number(),
  minutes: z.number(),
  unlock_hour: z.number().nullable(),
  label: z.string(),
});

export const DailyReviewWorkRowSchema = z.object({
  status: z.enum(['done', 'ready']),
  count: z.number(),
  minutes: z.number(),
  label: z.string(),
  href: z.string(),
  deck_ref: z.string(),
});

export const DailyReviewHomeSchema = z.object({
  title: z.string(),
  morning: DailyReviewHomeRowSchema,
  evening: DailyReviewHomeRowSchema,
  work_row: DailyReviewWorkRowSchema.nullable().optional(),
  quiet_line: z.string(),
  both_done: z.boolean(),
  both_done_line: z.string().nullable(),
  next_line: z.string().nullable(),
  streak_extra_mark: z.boolean(),
  evening_notification: z.string().nullable(),
  level_label: z.string().nullable().optional(),
  nudge: z
    .object({
      kind: z.enum(['down', 'up']),
      message: z.string(),
    })
    .nullable()
    .optional(),
});

export type DailyReviewHome = z.infer<typeof DailyReviewHomeSchema>;
