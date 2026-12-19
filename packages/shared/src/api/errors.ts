import { z } from 'zod';

/** Known learner-facing error codes (B8). Extend only by adding values. */
export const ApiErrorCodeSchema = z.enum([
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'VALIDATION_FAILED',
  'QUOTA_REACHED',
  'LESSON_GENERATING',
  'MONGO_UNAVAILABLE',
  'RATE_LIMITED',
  'STT_FAILED',
  'MIN_APP_VERSION',
  'LIMIT_REACHED',
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;
