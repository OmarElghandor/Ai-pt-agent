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

export const ChatLeaveChipSchema = z.object({
  id: z.enum(['continue_lesson', 'pause_lesson']),
  label: z.string(),
});

export type ChatLeaveChip = z.infer<typeof ChatLeaveChipSchema>;

export const ChatLessonRepeatSchema = z.object({
  target_tl: z.string(),
  attempts: z.number().optional(),
  original: z.string().optional(),
  changes: z
    .array(z.object({ from: z.string(), to: z.string() }))
    .optional(),
});

export const ChatLessonFixSchema = z.object({
  corrected_tl: z.string(),
  feedback_eg: z.string().nullable().optional(),
  original: z.string().optional(),
});

export const ChatLessonBlockCompleteSchema = z.object({
  stage: z.number(),
  filler_eg: z.string(),
});

export const ChatLessonMetricsSchema = z
  .object({
    status: z.string().optional(),
    step: z.string().optional(),
    topic_eg: z.string().optional(),
    task_index: z.number().optional(),
    attempts: z.number().optional(),
    task_eg: z.string().nullable().optional(),
    block_index: z.number().optional(),
    repeat: ChatLessonRepeatSchema.nullable().optional(),
    fix: ChatLessonFixSchema.nullable().optional(),
    chips: z.array(ChatLeaveChipSchema).nullable().optional(),
    block_complete: ChatLessonBlockCompleteSchema.nullable().optional(),
  })
  .passthrough();

export type ChatLessonMetrics = z.infer<typeof ChatLessonMetricsSchema>;

export const ChatTurnMetricsSchema = z
  .object({
    lesson: ChatLessonMetricsSchema.nullable().optional(),
    lesson_paused: z.boolean().optional(),
  })
  .passthrough();

export type ChatTurnMetrics = z.infer<typeof ChatTurnMetricsSchema>;

export function chatLessonFromMetrics(
  metrics: unknown,
): ChatLessonMetrics | null {
  if (!metrics || typeof metrics !== 'object') return null;
  const lesson = (metrics as { lesson?: unknown }).lesson;
  const parsed = ChatLessonMetricsSchema.safeParse(lesson);
  return parsed.success ? parsed.data : null;
}

export function chatLessonPausedFromMetrics(metrics: unknown): boolean {
  if (!metrics || typeof metrics !== 'object') return false;
  const m = metrics as { lesson_paused?: unknown; lesson?: { status?: unknown } };
  return m.lesson_paused === true || m.lesson?.status === 'paused';
}

export const ChatHintResponseSchema = z
  .object({
    tl: z.string(),
    ar: z.string().optional(),
  })
  .passthrough();

export type ChatHintResponse = z.infer<typeof ChatHintResponseSchema>;

export const ChatTranslateResponseSchema = z
  .object({
    ar: z.string(),
  })
  .passthrough();

export const ChatCorrectionSchema = z
  .object({
    severity: z.enum(['accent', 'error']),
    corrected_tl: z.string(),
    changes: z
      .array(z.object({ from: z.string(), to: z.string() }))
      .default([]),
    note_eg: z.string().optional(),
    ar: z.string().optional(),
    original: z.string().optional(),
  })
  .passthrough();

export type ChatCorrection = z.infer<typeof ChatCorrectionSchema>;

export const ChatCorrectResponseSchema = z
  .object({
    correction: ChatCorrectionSchema.nullable().optional(),
  })
  .passthrough();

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
