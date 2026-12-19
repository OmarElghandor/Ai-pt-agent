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

export const SceneMissionGoalSchema = z.object({
  id: z.string(),
  label_eg: z.string(),
});

export const SceneMissionSchema = z
  .object({
    intro_eg: z.string().optional(),
    goals: z.array(SceneMissionGoalSchema).default([]),
    current_goal: z.string().nullable().optional(),
    hint_words: z.string().optional(),
    done_ids: z.array(z.string()).default([]),
    skipped_ids: z.array(z.string()).optional(),
  })
  .passthrough();

export type SceneMission = z.infer<typeof SceneMissionSchema>;

export const ConvoOpeningChipSchema = z.union([
  z.string(),
  z.object({ tl: z.string(), eg: z.string().optional() }).passthrough(),
]);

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
    opening_chips: z.array(ConvoOpeningChipSchema).optional(),
    scene_mission: SceneMissionSchema.optional(),
    error: z.string().optional(),
  })
  .passthrough();

export type ConvoStartResponse = z.infer<typeof ConvoStartResponseSchema>;
