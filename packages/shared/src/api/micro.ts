import { z } from 'zod';

export const MicroDailyClipSchema = z
  .object({
    clip_id: z.string(),
    series_slug: z.string(),
    clip_slug: z.string(),
    title_ar: z.string(),
    title_tl: z.string(),
    layout: z.string().optional(),
    level: z.number().optional(),
  })
  .passthrough();

export const MicroDailyResponseSchema = z
  .object({
    local_date: z.string(),
    clip: MicroDailyClipSchema.nullable(),
  })
  .passthrough();

export type MicroDailyClip = z.infer<typeof MicroDailyClipSchema>;
export type MicroDailyResponse = z.infer<typeof MicroDailyResponseSchema>;

export const MicroSeriesRowSchema = z
  .object({
    slug: z.string(),
    title_ar: z.string().optional(),
    title_tl: z.string().optional(),
    clip_count: z.number().optional(),
    ready_clip_count: z.number().optional(),
  })
  .passthrough();

export const MicroSeriesListSchema = z
  .object({
    series: z.array(MicroSeriesRowSchema).optional(),
    finished_clips: z.array(z.unknown()).optional(),
  })
  .passthrough();

export type MicroSeriesList = z.infer<typeof MicroSeriesListSchema>;
