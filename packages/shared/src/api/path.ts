import { z } from 'zod';

export const PathDayStatusSchema = z.enum([
  'published',
  'draft',
  'reviewed',
  'locked',
]);

export const LearnerPathStatusSchema = z.enum([
  'locked',
  'scheduled',
  'available',
  'in_progress',
  'completed',
]);

export const PathDayRowSchema = z
  .object({
    day: z.number().int(),
    seq: z.number().int(),
    week: z.number().int(),
    title_tl: z.string(),
    title_ar: z.string(),
    situation_eg: z.string(),
    situation_tl: z.string().nullable().optional(),
    is_story: z.boolean(),
    is_light: z.boolean().optional(),
    is_test: z.boolean().optional(),
    status: PathDayStatusSchema,
    version: z.number().optional(),
    href: z.string().nullable(),
    learner_status: LearnerPathStatusSchema.optional(),
    opens_on: z.string().nullable().optional(),
    practised: z.boolean().optional(),
    bakra: z.boolean().optional(),
    steps_done: z.number().nullable().optional(),
    steps_total: z.number().nullable().optional(),
  })
  .passthrough();

export const PathPayloadSchema = z
  .object({
    days: z.array(PathDayRowSchema),
    target_lang: z.string(),
    dev: z.boolean(),
    current_day: z.number().int().nullable().optional(),
    cover_url: z.string().nullable().optional(),
  })
  .passthrough();

export type PathDayRowDto = z.infer<typeof PathDayRowSchema>;
export type PathPayloadDto = z.infer<typeof PathPayloadSchema>;
