import { z } from 'zod';

export const LibraryHomeEpisodeSchema = z
  .object({
    slug: z.string(),
    title_ar: z.string(),
    title_tl: z.string(),
    format: z.string(),
    layout: z.enum(['stage', 'transcript']),
    target_level: z.number(),
    duration_sec: z.number().nullable().optional(),
    image_url: z.string().nullable().optional(),
    finished: z.boolean(),
    last_line: z.number().optional(),
    updated_at: z.string().nullable().optional(),
  })
  .passthrough();

export type LibraryHomeEpisode = z.infer<typeof LibraryHomeEpisodeSchema>;

export const LibraryHomeResponseSchema = z.object({
  episodes: z.array(LibraryHomeEpisodeSchema),
});

export type LibraryHomeResponse = z.infer<typeof LibraryHomeResponseSchema>;

export const LibraryLineSchema = z
  .object({
    tl: z.string(),
    ar: z.string().optional(),
    speaker: z.string(),
    timing: z.object({ start: z.number(), end: z.number() }),
    tokens: z
      .array(
        z
          .object({
            text: z.string(),
            start: z.number(),
            end: z.number(),
            key: z.boolean().optional(),
            meaning_ar: z.string().optional(),
          })
          .passthrough(),
      )
      .optional(),
    backchannel: z.boolean().optional(),
  })
  .passthrough();

export const LibraryEpisodeViewSchema = z
  .object({
    slug: z.string(),
    title_tl: z.string(),
    title_ar: z.string(),
    format: z.string().optional(),
    layout: z.string().optional(),
    intro_eg: z.string().optional(),
    lines: z.array(LibraryLineSchema),
    cast: z
      .array(
        z
          .object({
            key: z.string(),
            name_tl: z.string().optional(),
          })
          .passthrough(),
      )
      .optional(),
    /** Optional stitched master when server provides one. */
    audio_url: z.string().nullable().optional(),
  })
  .passthrough();

export type LibraryEpisodeView = z.infer<typeof LibraryEpisodeViewSchema>;

export const LibraryEpisodePayloadSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('ready'),
    episode: LibraryEpisodeViewSchema,
    duration_s: z.number(),
  }),
  z.object({
    kind: z.literal('coming_soon'),
    title_ar: z.string(),
    format: z.string(),
    layout: z.string(),
  }),
]);

export type LibraryEpisodePayload = z.infer<typeof LibraryEpisodePayloadSchema>;
