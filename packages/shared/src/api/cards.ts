import { z } from 'zod';

const VocabLevelSchema = z.enum(['A1', 'A2', 'B1']);
export type VocabLevel = z.infer<typeof VocabLevelSchema>;

export const CardSentenceSchema = z
  .object({
    index: z.number().optional(),
    tl: z.string(),
    ar: z.string().optional(),
    highlight: z.string().optional(),
    blank: z.boolean().optional(),
    image_key: z.string().optional(),
    verb_line: z.string().nullable().optional(),
    conj_table: z
      .object({
        presente: z
          .object({
            eu: z.string().optional(),
            nós: z.string().optional(),
            ele: z.string().optional(),
          })
          .optional(),
        perfeito: z
          .object({
            eu: z.string().optional(),
            nós: z.string().optional(),
            ele: z.string().optional(),
          })
          .optional(),
      })
      .nullable()
      .optional(),
    tense_table: z
      .array(
        z.object({
          person: z.string(),
          tl: z.string(),
          used: z.boolean(),
        }),
      )
      .nullable()
      .optional(),
    person: z.string().optional(),
    tense: z.string().optional(),
    other_sentence: z
      .object({
        tl: z.string(),
        ar: z.string().optional(),
        highlight: z.string().optional(),
      })
      .optional(),
  })
  .passthrough();

export type CardSentence = z.infer<typeof CardSentenceSchema>;

export const CardConjugationRowSchema = z
  .object({
    person: z.string(),
    label_tl: z.string().optional(),
    label_ar: z.string().optional(),
    tl: z.string(),
    stem: z.string().optional(),
    ending: z.string().optional(),
    irregular: z.boolean().optional(),
  })
  .passthrough();

/** Full card face used by web CardFacePayload. Additive / passthrough. */
export const CardFaceSchema = z
  .object({
    item_id: z.string(),
    kind: z.string().optional(),
    tl: z.string(),
    ar: z.string().optional(),
    gender: z.enum(['m', 'f', 'n']).optional(),
    plural: z.string().optional(),
    example: z.string().optional(),
    example_ar: z.string().optional(),
    hint_tl: z.string().optional(),
    image_url: z.string().nullable().optional(),
    context_eg: z.string().optional(),
    role: z.enum(['said', 'heard']).optional(),
    variation_tl: z.string().optional(),
    replies_to_tl: z.string().optional(),
    lemma: z.string().optional(),
    verbClass: z.string().optional(),
    conjugation: z.array(CardConjugationRowSchema).optional(),
    sentence: CardSentenceSchema.optional(),
    audio_sentence_key: z.string().optional(),
    audio_word_key: z.string().optional(),
  })
  .passthrough();

export type CardFace = z.infer<typeof CardFaceSchema>;

/** Native item preview; web hydrates the same face on the review page. */
export const CardFaceLookupSchema = z
  .object({
    item_id: z.string(),
    face: CardFaceSchema,
  })
  .passthrough();

export type CardFaceLookup = z.infer<typeof CardFaceLookupSchema>;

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

export const CardsTodaySchema = z
  .object({
    local_date: z.string().optional(),
    status: z.string(),
    current_day: z.number().optional(),
    progress: z.object({
      rated: z.number(),
      total: z.number(),
    }),
    tomorrow: z.number(),
    return_after_break_line: z.string().nullable().optional(),
    mix: z
      .object({
        recent: z.number().optional(),
        weak: z.number().optional(),
        older: z.number().optional(),
        window: z.number().optional(),
        maint: z.number().optional(),
      })
      .optional(),
    cards: z.array(SessionCardRowSchema),
  })
  .passthrough();

export type CardsToday = z.infer<typeof CardsTodaySchema>;

export const DeckSessionSchema = z
  .object({
    deck_id: z.string(),
    title_tl: z.string().optional(),
    title_ar: z.string().optional(),
    cards: z.array(SessionCardRowSchema),
    intensive_session: z.boolean().optional(),
    early_review: z.boolean().optional(),
    empty_reason: z.string().optional(),
    group: z.string().optional(),
    group_title_tl: z.string().optional(),
    group_title_ar: z.string().optional(),
    past_budget_line: z.string().nullable().optional(),
    next_review_label: z.string().optional(),
    week: z.number().optional(),
    level: z.string().optional(),
    leftover: z.number().optional(),
    rated_today_skipped: z.number().optional(),
    include_new: z.boolean().optional(),
    offset: z.number().optional(),
    before: z
      .object({
        studied: z.number(),
        learned: z.number(),
        total: z.number(),
      })
      .optional(),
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
    situation_eg: z.string().optional(),
    situation_tl: z.string().nullable().optional(),
    total: z.number(),
    today: z.number().optional(),
    graduated: z.number().optional(),
    generated: z.boolean().optional(),
    item_ids: z.array(z.string()).optional(),
    status: z.string().optional(),
  })
  .passthrough();

export type SituationDeckSummary = z.infer<typeof SituationDeckSummarySchema>;

export const VerbDeckSummarySchema = z
  .object({
    id: z.string(),
    kind: z.literal('verb').optional(),
    lemma: z.string(),
    meaning_ar: z.string().optional(),
    verbClass: z.string().optional(),
    irregular: z.boolean().optional(),
    graduated: z.number(),
    total: z.number(),
  })
  .passthrough();

export type VerbDeckSummary = z.infer<typeof VerbDeckSummarySchema>;

export const DecksListingSchema = z
  .object({
    currentDay: z.number().int(),
    understood: z.number().optional(),
    said: z.number().optional(),
    graduatedTotal: z.number().optional(),
    weakCount: z.number().optional(),
    situations: z.array(SituationDeckSummarySchema),
    verbs: z.array(VerbDeckSummarySchema).optional(),
  })
  .passthrough();

export type DecksListing = z.infer<typeof DecksListingSchema>;

export const CardsContinueChipSchema = z
  .object({
    deck_id: z.string().optional(),
    deck_ref: z.string(),
    title_ar: z.string().optional().default(''),
    title_tl: z.string().optional().default(''),
    learned: z.number().optional().default(0),
    total: z.number().optional().default(0),
    mode: z.enum(['study', 'browse']).optional().default('study'),
    mode_label: z.string().optional().default(''),
  })
  .passthrough();

export const CardsHomeContinueSchema = z
  .object({
    pinned: CardsContinueChipSchema.nullable(),
    chips: z.array(CardsContinueChipSchema).default([]),
  })
  .passthrough();

export type CardsHomeContinue = z.infer<typeof CardsHomeContinueSchema>;

export const WorkDeckGroupSchema = z
  .object({
    id: z.string(),
    title_ar: z.string(),
    chip_ar: z.string(),
    total: z.number(),
    learned: z.number(),
    due_today: z.number(),
    new_today: z.number(),
    item_ids: z.array(z.string()).optional(),
  })
  .passthrough();

export type WorkDeckGroup = z.infer<typeof WorkDeckGroupSchema>;

export const WorkDeckHomeSchema = z
  .object({
    empty: z.boolean().optional(),
    deck_id: z.string().nullable(),
    deck_ref: z.string().nullable().optional(),
    title_ar: z.string().nullable().optional(),
    title_tl: z.string().nullable().optional(),
    said: z.number().optional(),
    understood: z.number().optional(),
    due_today: z.number().optional(),
    new_today: z.number().optional(),
    intensive: z.boolean().optional(),
    learned: z.number().optional(),
    total: z.number().optional(),
    due_count: z.number().optional(),
    groups: z.array(WorkDeckGroupSchema).optional(),
  })
  .passthrough();

export type WorkDeckHome = z.infer<typeof WorkDeckHomeSchema>;

export const LevelsDeckRowSchema = z
  .object({
    key: z.string(),
    deck_id: z.string(),
    deck_ref: z.string(),
    level: VocabLevelSchema,
    topic_id: z.string().optional(),
    topic_order: z.number().optional(),
    deck_order: z.number().optional(),
    title_tl: z.string(),
    title_ar: z.string(),
    total: z.number(),
    learned: z.number(),
    due_today: z.number().optional(),
    locked: z.boolean().optional(),
    is_current: z.boolean().optional(),
    image_url: z.string().nullable().optional(),
    preview_image_urls: z.array(z.string()).optional(),
  })
  .passthrough();

export type LevelsDeckRow = z.infer<typeof LevelsDeckRowSchema>;

export const LevelsTopicSectionSchema = z
  .object({
    id: z.string(),
    level: VocabLevelSchema,
    order: z.number().optional(),
    title_tl: z.string().optional(),
    title_ar: z.string().optional(),
    decks: z.array(LevelsDeckRowSchema),
  })
  .passthrough();

export const LevelsLevelSectionSchema = z
  .object({
    level: VocabLevelSchema,
    topics: z.array(LevelsTopicSectionSchema),
  })
  .passthrough();

export const LevelsTabMetaSchema = z
  .object({
    needs_starting_level: z.boolean(),
    starting_level: VocabLevelSchema,
    path_deck_key: z.string().nullable(),
    path_topic_title: z.string().nullable(),
    path_deck_title: z.string().nullable(),
    say_count: z.number(),
    understand_count: z.number(),
    pace: z.string().optional(),
    pace_line: z.string().optional(),
    ordered_keys: z.array(z.string()).optional(),
    empty: z.boolean(),
  })
  .passthrough();

export type LevelsTabMeta = z.infer<typeof LevelsTabMetaSchema>;

export const LevelsTabHomeSchema = z
  .object({
    empty: z.boolean(),
    needs_starting_level: z.boolean(),
    starting_level: VocabLevelSchema,
    path_deck_key: z.string().nullable(),
    path_topic_title: z.string().nullable(),
    path_deck_title: z.string().nullable(),
    say_count: z.number(),
    understand_count: z.number(),
    pace: z.string().optional(),
    pace_line: z.string().optional(),
    levels: z.array(LevelsLevelSectionSchema).optional(),
    topics: z.array(LevelsTopicSectionSchema).optional(),
    decks: z.array(LevelsDeckRowSchema).optional(),
    level: VocabLevelSchema.optional(),
  })
  .passthrough();

export type LevelsTabHome = z.infer<typeof LevelsTabHomeSchema>;

export const DeckItemRowSchema = z
  .object({
    item_id: z.string(),
    tl: z.string(),
    gender: z.enum(['m', 'f', 'n']).optional(),
    type: z.string().optional(),
    status: z.enum(['new', 'reviewing', 'weak', 'graduated']).or(z.string()),
  })
  .passthrough();

export const DeckDetailSchema = z
  .object({
    id: z.string(),
    kind: z.enum(['situation', 'verb', 'weak', 'custom', 'official']).or(z.string()),
    day: z.number().optional(),
    title_tl: z.string(),
    title_ar: z.string().optional(),
    situation_eg: z.string().optional(),
    total: z.number(),
    today: z.number().optional(),
    graduated: z.number().optional(),
    items: z.array(DeckItemRowSchema).default([]),
    needs_generate: z.boolean().optional(),
    added: z.boolean().optional(),
    added_count: z.number().optional(),
    reportable: z.boolean().optional(),
    group: z.string().optional(),
    group_title_ar: z.string().optional(),
  })
  .passthrough();

export type DeckDetail = z.infer<typeof DeckDetailSchema>;

export const PublicDeckTileSchema = z
  .object({
    id: z.string(),
    title_tl: z.string(),
    title_ar: z.string().optional(),
    word_count: z.number().optional(),
    added_count: z.number().optional(),
    tags: z.array(z.string()).optional(),
  })
  .passthrough();

export type PublicDeckTile = z.infer<typeof PublicDeckTileSchema>;

export const PublicDecksListingSchema = z
  .object({
    decks: z.array(PublicDeckTileSchema).default([]),
    total: z.number().optional(),
  })
  .passthrough();

export const MicroSeriesTileSchema = z
  .object({
    id: z.string().nullable().optional(),
    slug: z.string(),
    title_ar: z.string().optional(),
    title_tl: z.string().optional(),
    clip_count: z.number().optional(),
    finished_count: z.number().optional(),
    in_progress: z.boolean().optional(),
    official_deck_id: z.string().nullable().optional(),
    levels: z.array(z.number()).optional(),
  })
  .passthrough();

export type MicroSeriesTile = z.infer<typeof MicroSeriesTileSchema>;

export const MicroSeriesListingSchema = z
  .object({
    all: z.array(MicroSeriesTileSchema).optional(),
  })
  .passthrough();

export const CustomDeckQuotaSchema = z
  .object({
    remaining: z.number().optional(),
  })
  .passthrough();

export const CustomDeckFoundSchema = z
  .object({
    decks: z
      .array(
        z
          .object({
            id: z.string(),
            title_tl: z.string().optional(),
            title_ar: z.string().optional(),
            word_count: z.number().optional(),
          })
          .passthrough(),
      )
      .optional(),
  })
  .passthrough();

export const CustomDeckGenerateSchema = z
  .object({
    ok: z.boolean().optional(),
    draft_id: z.string().optional(),
    title_ar: z.string().optional(),
    words: z
      .array(
        z
          .object({
            key: z.string(),
            tl: z.string(),
            ar: z.string().optional(),
            pos: z.string().optional(),
          })
          .passthrough(),
      )
      .optional(),
    message_eg: z.string().optional(),
    quota_remaining: z.number().optional(),
  })
  .passthrough();

export const CustomDeckSaveSchema = z
  .object({
    ok: z.boolean().optional(),
    deck_id: z.string().optional(),
    message_eg: z.string().optional(),
  })
  .passthrough();

export const UserDeckStateSchema = z
  .object({
    state: z.string().optional(),
  })
  .passthrough();

export const WeekSessionCountsSchema = z
  .object({
    level: z.string().optional(),
    weeks: z.record(z.string(), z.number()).optional(),
  })
  .passthrough();

export const CardRatingSchema = z.enum(['again', 'hard', 'easy', 'know']);
export type CardRating = z.infer<typeof CardRatingSchema>;
