import { z } from 'zod';

export const SceneCatalogEntrySchema = z
  .object({
    n: z.number(),
    id: z.string(),
    round: z.number().optional(),
    emoji: z.string().default(''),
    title_tl: z.string(),
    title_ar: z.string(),
    recommended_day: z.number().optional(),
    place_eg: z.string().optional(),
    task_eg: z.string().optional(),
    resume: z.boolean().optional(),
    finished: z.boolean().default(false),
    active_session_id: z.string().nullable().optional(),
  })
  .passthrough();

export type SceneCatalogEntry = z.infer<typeof SceneCatalogEntrySchema>;

export const SceneCatalogSchema = z
  .object({
    target_lang: z.string(),
    path: z.array(SceneCatalogEntrySchema).default([]),
    next: SceneCatalogEntrySchema.nullable().optional(),
    past: z.array(SceneCatalogEntrySchema).default([]),
    path_finished: z.boolean().optional(),
  })
  .passthrough();

export type SceneCatalog = z.infer<typeof SceneCatalogSchema>;

/** Subset of convo start response used by role-play. */
export const ConvoStartResponseSchema = z
  .object({
    session_id: z.string(),
    topic_id: z.string().optional(),
    title_tl: z.string().optional(),
    title_ar: z.string().optional(),
    character_id: z.string().nullable().optional(),
    pending_tl: z.string().nullable().optional(),
    opening: z
      .object({
        character: z
          .object({
            tl: z.string(),
            ar: z.string().optional(),
            coach_eg: z.string().optional(),
          })
          .passthrough(),
        intro_eg: z.string().optional(),
      })
      .passthrough()
      .optional(),
    error: z.string().optional(),
  })
  .passthrough();

export type ConvoStartResponse = z.infer<typeof ConvoStartResponseSchema>;
