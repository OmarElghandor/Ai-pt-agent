import { z } from 'zod';

export const ConvoReviewStatusSchema = z.enum([
  'empty',
  'building',
  'flagged',
  'ready',
]);

export const ConvoReviewCurrentSchema = z
  .object({
    beat_id: z.string().optional(),
    beat_kind: z.string().optional(),
    scene_id: z.string().optional(),
    scene_title: z.string().optional(),
    narration_eg: z.string().optional(),
    character_line: z.string().optional(),
    character_ar: z.string().optional(),
    speaker: z.string().optional(),
    help_first_words: z.string().optional(),
  })
  .passthrough();

export type ConvoReviewCurrent = z.infer<typeof ConvoReviewCurrentSchema>;

export const ConvoReviewStartResponseSchema = z
  .object({
    status: ConvoReviewStatusSchema,
    window_key: z.string().optional(),
    window_days: z.array(z.number()).optional(),
    session_id: z.string().optional(),
    pack_version: z.string().optional(),
    scenes: z
      .array(z.object({ id: z.string(), title_eg: z.string() }).passthrough())
      .optional(),
    current: ConvoReviewCurrentSchema.optional(),
    learner_name: z.string().optional(),
    message: z.string().optional(),
    error: z.string().optional(),
  })
  .passthrough();

export type ConvoReviewStartResponse = z.infer<
  typeof ConvoReviewStartResponseSchema
>;

export const ConvoReviewShownSchema = z
  .object({
    ack_eg: z.string().optional(),
    fold_ack: z.boolean().optional(),
    fix_line: z.string().optional(),
    hint_eg: z.string().optional(),
    repeat_prompt: z.boolean().optional(),
    given_answer: z.string().optional(),
    next_line: z.string().optional(),
    next_line_ar: z.string().optional(),
    narration_eg: z.string().optional(),
    character_line: z.string().optional(),
    character_ar: z.string().optional(),
    chips: z.array(z.enum(['continue', 'done'])).optional(),
    highlight: z
      .array(z.object({ word: z.string(), kind: z.enum(['fix', 'ok']) }))
      .optional(),
    courtesy_tip_eg: z.string().optional(),
    also_say_tl: z.string().optional(),
    bridge_tl: z.string().optional(),
    scene_id: z.string().optional(),
    scene_title: z.string().optional(),
    speaker: z.string().optional(),
    help_first_words: z.string().optional(),
  })
  .passthrough();

export type ConvoReviewShown = z.infer<typeof ConvoReviewShownSchema>;

export const ConvoReviewTurnResponseSchema = z
  .object({
    verdict: z.string(),
    shown: ConvoReviewShownSchema.optional(),
    done: z.boolean().optional(),
    current: ConvoReviewCurrentSchema.optional(),
    session_status: z.string().optional(),
    error: z.string().optional(),
  })
  .passthrough();

export type ConvoReviewTurnResponse = z.infer<
  typeof ConvoReviewTurnResponseSchema
>;

export const ConvoReviewPackStatusSchema = z
  .object({
    status: z.string(),
    window_key: z.string().optional(),
    window_days: z.array(z.number()).optional(),
    version: z.string().optional(),
    message: z.string().optional(),
  })
  .passthrough();

export type ConvoReviewPackStatus = z.infer<typeof ConvoReviewPackStatusSchema>;

export const CONVO_REVIEW_PASS_VERDICTS = [
  'correct',
  'correct_form',
  'correct_fixed',
  'fits_context',
] as const;

export function isConvoReviewPass(verdict: string): boolean {
  return (CONVO_REVIEW_PASS_VERDICTS as readonly string[]).includes(verdict);
}
