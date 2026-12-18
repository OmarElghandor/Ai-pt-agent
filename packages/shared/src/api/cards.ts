import { z } from 'zod';

export const CardFaceSchema = z
  .object({
    item_id: z.string(),
    kind: z.string().optional(),
    tl: z.string(),
    ar: z.string().optional(),
    gender: z.enum(['m', 'f', 'n']).optional(),
    example: z.string().optional(),
    image_url: z.string().nullable().optional(),
  })
  .passthrough();

export type CardFace = z.infer<typeof CardFaceSchema>;

export const SessionCardRowSchema = z.object({
  item_id: z.string(),
  bucket: z.string().optional(),
  kind: z.enum(['due', 'new', 'early']).optional(),
  rating: z.string().nullable().optional(),
  face: CardFaceSchema.nullable().optional(),
});

export type SessionCardRow = z.infer<typeof SessionCardRowSchema>;

export const DailyReviewPlaySchema = z
  .object({
    local_date: z.string(),
    session: z.enum(['morning', 'evening']),
    progress: z.object({
      rated: z.number(),
      total: z.number(),
    }),
    cards: z.array(SessionCardRowSchema),
    home: z.unknown().optional(),
  })
  .passthrough();

export type DailyReviewPlay = z.infer<typeof DailyReviewPlaySchema>;

export const DeckSessionSchema = z
  .object({
    deck_id: z.string(),
    title_tl: z.string().optional(),
    title_ar: z.string().optional(),
    cards: z.array(SessionCardRowSchema),
    intensive_session: z.boolean().optional(),
    early_review: z.boolean().optional(),
    empty_reason: z.string().optional(),
  })
  .passthrough();

export type DeckSession = z.infer<typeof DeckSessionSchema>;

export const SituationDeckSummarySchema = z
  .object({
    id: z.string(),
    kind: z.literal('situation').optional(),
    day: z.number().int(),
    title_tl: z.string(),
    title_ar: z.string(),
    total: z.number(),
    today: z.number().optional(),
    graduated: z.number().optional(),
    generated: z.boolean().optional(),
    status: z.string().optional(),
  })
  .passthrough();

export const DecksListingSchema = z
  .object({
    currentDay: z.number().int(),
    understood: z.number().optional(),
    said: z.number().optional(),
    situations: z.array(SituationDeckSummarySchema),
    verbs: z.array(z.unknown()).optional(),
  })
  .passthrough();

export type DecksListing = z.infer<typeof DecksListingSchema>;

export const CardsContinueChipSchema = z.object({
  deck_id: z.string().optional(),
  deck_ref: z.string(),
  title_ar: z.string(),
  title_tl: z.string(),
  learned: z.number(),
  total: z.number(),
  mode: z.enum(['study', 'browse']),
  mode_label: z.string(),
});

export const CardsHomeContinueSchema = z.object({
  pinned: CardsContinueChipSchema.nullable(),
  chips: z.array(CardsContinueChipSchema),
});

export type CardsHomeContinue = z.infer<typeof CardsHomeContinueSchema>;

export const WorkDeckHomeSchema = z
  .object({
    deck_id: z.string().nullable(),
    deck_ref: z.string().optional(),
    title_ar: z.string().optional(),
    title_tl: z.string().optional(),
    intensive: z.boolean().optional(),
    learned: z.number().optional(),
    total: z.number().optional(),
    due_count: z.number().optional(),
  })
  .passthrough();

export type WorkDeckHome = z.infer<typeof WorkDeckHomeSchema>;

export const CardRatingSchema = z.enum(['again', 'hard', 'easy', 'know']);
export type CardRating = z.infer<typeof CardRatingSchema>;
