import { z } from 'zod';

/** GET /api/v2/lessons/[day]/play */
export const LessonPlayResumeSchema = z.object({
  step_id: z.string(),
  item_index: z.number().optional(),
  turn_index: z.number().optional(),
});

export const LessonChatTeacherBubbleSchema = z.object({
  kind: z.literal('teacher'),
  text: z.string(),
  fillerType: z.string().optional(),
  audio_url: z.string().optional(),
});

export const LessonChatTurnSchema = z
  .object({
    index: z.number().int().nonnegative(),
    stepId: z.string(),
    stepTitle: z.string(),
    itemIndex: z.number().int().optional(),
    transitionKey: z.string(),
    teacher: z.array(LessonChatTeacherBubbleSchema),
    content: z
      .object({
        kind: z.string(),
      })
      .passthrough(),
    chips: z.array(
      z.object({
        id: z.string(),
        label: z.string(),
      }),
    ),
    why: z.string().optional(),
  })
  .passthrough();

/** Resolved conjugation form from the verified table (`verb.<lemma>:<tense>:<person>`). */
export const LessonFormViewSchema = z
  .object({
    id: z.string(),
    tl: z.string(),
    stem: z.string(),
    ending: z.string(),
    irregular: z.boolean(),
  })
  .passthrough();

export const LessonPlayResponseSchema = z
  .object({
    day: z.number().int().positive(),
    target_lang: z.string(),
    version: z.number(),
    status: z.string(),
    pack: z.unknown(),
    story: z.unknown().nullable(),
    chat_script: z.record(z.string(), z.unknown()).nullable(),
    resume: LessonPlayResumeSchema.nullable(),
    steps: z.unknown().nullable(),
    learner_name: z.string().nullable(),
    /** Built chat turns (B13 / MB6) — same order as web LessonChatSession. */
    turns: z.array(LessonChatTurnSchema).optional(),
    chat_steps: z
      .array(z.object({ id: z.string(), title: z.string() }))
      .optional(),
    /** Conjugation forms referenced by lesson pages. Never LLM-written. */
    forms: z.record(z.string(), LessonFormViewSchema).optional(),
  })
  .passthrough();

export type LessonPlayResponse = z.infer<typeof LessonPlayResponseSchema>;
export type LessonChatTurnDto = z.infer<typeof LessonChatTurnSchema>;
export type LessonFormView = z.infer<typeof LessonFormViewSchema>;
