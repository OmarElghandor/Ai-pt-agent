import { z } from 'zod';

export const ReportSurfaceSchema = z.enum([
  'chat',
  'roleplay',
  'lesson',
  'practice',
  'other',
]);

export const AiReplyReportRequestSchema = z.object({
  kind: z.literal('ai_reply'),
  note: z.string().min(1).max(2000),
  message_text: z.string().min(1).max(4000),
  session_id: z.string().optional(),
  surface: ReportSurfaceSchema.optional(),
  pair_id: z.string().optional(),
  course_id: z.string().optional(),
});

export type AiReplyReportRequest = z.infer<typeof AiReplyReportRequestSchema>;

export const ReportResponseSchema = z.object({
  ok: z.boolean(),
  id: z.string().optional(),
});
