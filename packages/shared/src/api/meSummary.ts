import { z } from 'zod';
import { EntitlementsResponseSchema } from './entitlements';
import { WeeksSummaryBlockSchema } from './weeksSummary';

const StepRefSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    href: z.string().nullable(),
  })
  .passthrough();

export const CurrentDayStepsSummarySchema = z
  .object({
    done: z.number(),
    total: z.number(),
    next_step: StepRefSchema.nullable(),
    last_done_step: StepRefSchema.nullable(),
    started: z.boolean(),
    last_step_done_at: z.string().nullable().optional(),
    practised: z.boolean().optional(),
    total_minutes: z.number().optional(),
    first_step_href: z.string().nullable().optional(),
    practice_href: z.string().nullable().optional(),
    day_map_href: z.string(),
    completed: z.boolean(),
  })
  .passthrough();

export const MeSuggestionSchema = z
  .object({
    kind: z.string(),
    text: z.string(),
  })
  .passthrough();

/**
 * Contract for GET /api/v2/me/summary (B12).
 * Additive-only while any supported app version reads it.
 * Uses passthrough so web can add fields without breaking mobile parse.
 */
export const MeSummarySchema = z
  .object({
    name: z.string(),
    gender: z.string().nullable(),
    onboarded: z.boolean(),
    target_lang: z.string(),
    current_day: z.number().int().nullable(),
    current_day_title_ar: z.string().nullable(),
    current_day_title_tl: z.string().nullable(),
    bakra: z.boolean(),
    completed_days: z.number().int(),
    current_day_steps: CurrentDayStepsSummarySchema.nullable(),
    streak: z.object({
      current: z.number(),
      best: z.number(),
      today_counts: z.boolean(),
      grace_left: z.number(),
      grace_line: z.string().nullable(),
      daily_review_both: z.boolean().optional(),
    }),
    levels: z.object({
      understood: z.number(),
      said: z.number(),
    }),
    deck: z.object({
      left: z.number(),
      total: z.number(),
      done: z.boolean(),
    }),
    daily_review: z
      .object({
        morning_done: z.boolean(),
        evening_done: z.boolean(),
        morning_count: z.number(),
        evening_count: z.number(),
        both_done: z.boolean(),
      })
      .nullable()
      .optional(),
    review: z
      .object({
        budget_minutes: z.number(),
        rounds_total: z.number(),
        rounds_done: z.number(),
        done: z.boolean(),
        in_progress: z.boolean(),
      })
      .nullable(),
    mastery: z.object({
      mastered_words: z.number(),
      mastered_phrases: z.number(),
      recalled: z.number(),
      reviewing: z.number(),
      mastered_today: z.number(),
      line_eg: z.string(),
    }),
    weak_spots: z.array(z.unknown()),
    last_conversation: z.unknown().nullable(),
    suggestion: MeSuggestionSchema.nullable(),
    weeks: WeeksSummaryBlockSchema.or(z.unknown()),
    entitlement: EntitlementsResponseSchema.optional(),
    usage: z
      .object({
        tier: z.enum(['free', 'subscriber']),
        day: z.string(),
        timezone: z.string(),
        kinds: z.record(z.string(), z.unknown()),
        limits: z.object({
          free: z.record(z.string(), z.number()),
          subscriber: z.record(z.string(), z.number()),
        }),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export type MeSummary = z.infer<typeof MeSummarySchema>;
export type CurrentDayStepsSummary = z.infer<typeof CurrentDayStepsSummarySchema>;

export {
  WeeksSummaryBlockSchema,
  WeekDayDeckSummarySchema,
  DailyReviewHomeSchema,
  type WeeksSummaryBlock,
  type WeekDayDeckSummary,
  type DailyReviewHome,
} from './weeksSummary';
