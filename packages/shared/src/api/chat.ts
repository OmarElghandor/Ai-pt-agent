import { z } from 'zod';

export const ChatModeSchema = z.enum(['free', 'custom']);
export type ChatMode = z.infer<typeof ChatModeSchema>;

export const ChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  text: z.string(),
  at: z.string().optional(),
});

export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const ChatStartResponseSchema = z
  .object({
    session_id: z.string(),
    mode: ChatModeSchema.optional(),
    resumed: z.boolean().optional(),
    messages: z.array(ChatMessageSchema).default([]),
    lesson: z.unknown().nullable().optional(),
    error: z.string().optional(),
  })
  .passthrough();

export type ChatStartResponse = z.infer<typeof ChatStartResponseSchema>;

export const ChatLessonTopicSchema = z.object({
  id: z.string(),
  topic_eg: z.string(),
});

export const ChatLessonTopicsResponseSchema = z.object({
  topics: z.array(ChatLessonTopicSchema),
});

export type ChatLessonTopicsResponse = z.infer<
  typeof ChatLessonTopicsResponseSchema
>;

/** SSE event shapes from POST /api/v2/chat/turn. */
export const ChatStreamEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('delta'), text: z.string() }),
  z.object({ type: z.literal('status'), message: z.string() }),
  z.object({
    type: z.literal('meaning'),
    tl: z.string(),
    ar: z.string(),
  }),
  z.object({
    type: z.literal('done'),
    reply: z.string(),
    session_id: z.string().optional(),
    metrics: z.unknown().optional(),
  }),
  z.object({ type: z.literal('error'), message: z.string() }),
]);

export type ChatStreamEvent = z.infer<typeof ChatStreamEventSchema>;

export function asChatStreamEvent(raw: unknown): ChatStreamEvent | null {
  const parsed = ChatStreamEventSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
