import { z } from 'zod';

/** POST /api/v2/stt success body */
export const SttResponseSchema = z.object({
  text: z.string(),
});

export type SttResponse = z.infer<typeof SttResponseSchema>;
