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
    order: z.number().optional(),
    title_ar: z.string().optional(),
    title_tl: z.string().optional(),
    clip_count: z.number().optional(),
    status: z.enum(['missing', 'generating', 'ready']).optional(),
    id: z.string().nullable().optional(),
    finished_count: z.number().optional(),
    in_progress: z.boolean().optional(),
    official_deck_id: z.string().nullable().optional(),
    levels: z.array(z.number()).optional(),
    ready_clip_count: z.number().optional(),
    thumb_url: z.string().nullable().optional(),
    sample_tls: z.array(z.string()).optional(),
  })
  .passthrough();

export type MicroSeriesRow = z.infer<typeof MicroSeriesRowSchema>;

export const MicroFinishedClipSchema = z
  .object({
    id: z.string(),
    slug: z.string(),
    series_slug: z.string(),
    series_order: z.number().optional(),
    series_title_ar: z.string().optional(),
    title_ar: z.string(),
    title_tl: z.string(),
    level: z.number(),
    order: z.number().optional(),
    line_count: z.number().optional(),
    official_deck_id: z.string().nullable().optional(),
  })
  .passthrough();

export type MicroFinishedClip = z.infer<typeof MicroFinishedClipSchema>;

export const MicroSeriesListSchema = z
  .object({
    series: z.array(MicroSeriesRowSchema).optional(),
    all: z.array(MicroSeriesRowSchema).optional(),
    finished_clips: z.array(MicroFinishedClipSchema).optional(),
  })
  .passthrough();

export type MicroSeriesList = z.infer<typeof MicroSeriesListSchema>;

export const MicroClipLineSchema = z
  .object({
    item_id: z.string(),
    tl: z.string(),
    ar: z.string(),
    icon_url: z.string().nullable().optional(),
    box: z
      .object({
        x: z.number(),
        y: z.number(),
        w: z.number(),
        h: z.number(),
      })
      .nullable()
      .optional(),
    region_label: z.string().nullable().optional(),
    highlight: z
      .object({
        start: z.number(),
        end: z.number(),
      })
      .nullable()
      .optional(),
  })
  .passthrough();

export type MicroClipLine = z.infer<typeof MicroClipLineSchema>;

export const MicroClipViewSchema = z
  .object({
    id: z.string(),
    slug: z.string(),
    order: z.number().optional(),
    layout: z.enum(['list', 'pairs', 'scene', 'rule']),
    title_tl: z.string(),
    title_ar: z.string(),
    note: z.string().nullable().optional(),
    level: z.number(),
    main_image_url: z.string().nullable().optional(),
    scene_key: z.string().nullable().optional(),
    pointer_from: z
      .object({
        x: z.number(),
        y: z.number(),
      })
      .nullable()
      .optional(),
    rule_card: z
      .object({
        pattern_tl: z.string(),
        pattern_ar: z.string().optional(),
        ending_table: z
          .array(
            z.object({
              label: z.string(),
              from: z.string(),
              to: z.string(),
            }),
          )
          .optional(),
      })
      .nullable()
      .optional(),
    lines: z.array(MicroClipLineSchema),
    revealed_count: z.number().optional(),
    finished: z.boolean().optional(),
  })
  .passthrough();

export type MicroClipView = z.infer<typeof MicroClipViewSchema>;

export const MicroSeriesDetailSchema = z
  .object({
    series: z
      .object({
        id: z.string().optional(),
        slug: z.string(),
        title_ar: z.string().optional(),
        title_tl: z.string().optional(),
        official_deck_id: z.string().nullable().optional(),
      })
      .passthrough(),
    clips: z.array(MicroClipViewSchema),
  })
  .passthrough();

export type MicroSeriesDetail = z.infer<typeof MicroSeriesDetailSchema>;

export const MicroProgressActionSchema = z.enum([
  'start',
  'reveal',
  'finish',
  'save_line',
  'review',
]);

export type MicroProgressAction = z.infer<typeof MicroProgressActionSchema>;

export const MicroProgressBodySchema = z
  .object({
    action: MicroProgressActionSchema,
    revealed_count: z.number().optional(),
    item_id: z.string().optional(),
  })
  .passthrough();

export type MicroProgressBody = z.infer<typeof MicroProgressBodySchema>;

export const MicroEnsureStatusSchema = z
  .object({
    status: z.enum(['ready', 'generating', 'missing', 'failed']).optional(),
    series_slug: z.string().optional(),
    error: z.string().optional(),
    clip_errors: z
      .array(
        z.object({
          slug: z.string(),
          reason: z.string(),
          message: z.string(),
        }),
      )
      .optional(),
  })
  .passthrough();

export type MicroEnsureStatus = z.infer<typeof MicroEnsureStatusSchema>;
