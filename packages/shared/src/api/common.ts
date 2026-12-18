import { z } from 'zod';

/** Standard API error body (B8). Codes are stable; UI maps them to strings. */
export const ApiErrorSchema = z.object({
  code: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
  /** Legacy free-text — do not add new uses; prefer `code`. */
  error: z.string().optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export const UiLocaleSchema = z.enum(['ar-EG', 'en']);
export type UiLocale = z.infer<typeof UiLocaleSchema>;

/** Headers the native app sends on every request (§2.8). */
export const AppClientHeadersSchema = z.object({
  'x-app-version': z.string().min(1),
  'x-app-platform': z.enum(['ios', 'android', 'web']),
  'x-ui-locale': UiLocaleSchema,
});
export type AppClientHeaders = z.infer<typeof AppClientHeadersSchema>;
