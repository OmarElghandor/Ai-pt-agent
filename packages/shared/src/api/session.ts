import { z } from 'zod';

export const NourSessionCorrectionSchema = z
  .object({
    severity: z.string(),
    corrected_tl: z.string(),
    original: z.string(),
    note_eg: z.string().optional(),
    ar: z.string().optional(),
  })
  .passthrough();

export type NourSessionCorrection = z.infer<typeof NourSessionCorrectionSchema>;

export const NourSessionMessageSchema = z
  .object({
    role: z.enum(['user', 'assistant']),
    text: z.string(),
    translation_ar: z.string().nullable().optional(),
    at: z.string().optional(),
    correction: NourSessionCorrectionSchema.nullable().optional(),
  })
  .passthrough();

export type NourSessionMessage = z.infer<typeof NourSessionMessageSchema>;

export const NourSessionEndSummarySchema = z
  .object({
    used: z.array(z.string()).default([]),
    heard: z.array(z.string()).default([]),
    recalled: z.array(z.string()).default([]),
    weak_points: z.array(z.string()).default([]),
    next_topic: z.string().optional(),
  })
  .passthrough();

export type NourSessionEndSummary = z.infer<typeof NourSessionEndSummarySchema>;

export const NourSessionStartResponseSchema = z
  .object({
    session_id: z.string(),
    topic: z.string().optional(),
    topic_title_eg: z.string().optional(),
    topic_title_tl: z.string().optional(),
    status: z.string().optional(),
    messages: z.array(NourSessionMessageSchema).default([]),
  })
  .passthrough();

export type NourSessionStartResponse = z.infer<
  typeof NourSessionStartResponseSchema
>;

export const NourSessionStateResponseSchema = z
  .object({
    topic_title_eg: z.string().optional(),
    topic_title_tl: z.string().optional(),
    session: z
      .object({
        id: z.string(),
        topic: z.string().optional(),
        status: z.string().optional(),
        messages: z.array(NourSessionMessageSchema).default([]),
        end_summary: NourSessionEndSummarySchema.nullable().optional(),
      })
      .passthrough(),
  })
  .passthrough();

export type NourSessionStateResponse = z.infer<
  typeof NourSessionStateResponseSchema
>;

/** SSE event shapes from POST /api/v2/session/turn. */
export const NourSessionStreamEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('delta'), text: z.string() }),
  z.object({
    type: z.literal('done'),
    reply: z.string().optional(),
    translation_ar: z.string().nullable().optional(),
    status: z.string().optional(),
    correction: NourSessionCorrectionSchema.nullable().optional(),
    end_summary: NourSessionEndSummarySchema.nullable().optional(),
  }),
  z.object({ type: z.literal('error'), message: z.string() }),
]);

export type NourSessionStreamEvent = z.infer<
  typeof NourSessionStreamEventSchema
>;

export function asNourSessionStreamEvent(
  raw: unknown,
): NourSessionStreamEvent | null {
  const parsed = NourSessionStreamEventSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
