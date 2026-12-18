import { z } from 'zod';

/** POST /api/v2/answers — request is validated server-side; response is additive. */
export const AnswerResponseSchema = z
  .object({
    ok: z.boolean().optional(),
    verdict: z.string().optional(),
    correct: z.boolean().optional(),
    duplicate: z.boolean().optional(),
    feedback_eg: z.string().optional(),
    corrected_tl: z.string().optional(),
    /** Shared scorer (22) — never shown to the learner. */
    score: z.number().optional(),
    not_attempt: z.boolean().optional(),
  })
  .passthrough();

export type AnswerResponse = z.infer<typeof AnswerResponseSchema>;
