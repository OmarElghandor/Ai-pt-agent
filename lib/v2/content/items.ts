import { z } from 'zod';
import { RtGroupSchema } from './rt';

const MarkSchema = z.object({
  text: z.string(),
  group: RtGroupSchema,
});

const MediaSchema = z
  .object({
    icon: z.string().optional(),
    image: z.string().optional(),
    audio: z.string().optional(),
  })
  .passthrough();

/** Denormalized ready image link written from v2_images. */
export const ItemImageLinkSchema = z.object({
  key: z.string().min(1),
  url: z.string().min(1),
});

export const TenseSchema = z.enum([
  'inf',
  'pres',
  'pret',
  'imperf',
  'fut',
  'cond',
  'imp',
]);

export const PersonSchema = z.enum(['eu', 'tu', 'ele', 'nos', 'eles']);

/** Page index (0-based) where this item first appears — set by outline assembly. */
const IntroducedOnPage = z.number().int().nonnegative().optional();

function idPrefixed(prefix: string) {
  return z
    .string()
    .min(1)
    .refine((id) => id.startsWith(`${prefix}.`), {
      message: `id must start with ${prefix}.`,
    });
}

/** word.* , num.* (picture-card numbers), verb lemma, or set.<name>.<slug>. */
const WORD_OR_VERB_LEMMA_ID = z
  .string()
  .min(1)
  .refine(
    (id) =>
      id.startsWith('word.') ||
      id.startsWith('num.') ||
      (/^verb\.[a-z_]+$/i.test(id) && !id.includes(':')) ||
      /^set\.[^.]+\.[^.]+/.test(id),
    {
      message:
        'id must be word.*, num.*, verb.<lemma> (no tense:person), or set.<name>.<slug>',
    },
  );

const ExtraFlag = z.boolean().optional();

/**
 * Flashcard eligibility. Explicit false for set items, recycle copies, etc.
 * Omitted → inferred by isFlashcardItem (with NO_CARD_LEMMAS fallback).
 */
const HasCardFlag = z.boolean().optional();

/** Derived pattern examples use pattern.<x>.ex.<n>; other phrases keep phrase.*. */
const PhraseOrPatternExId = z
  .string()
  .min(1)
  .refine(
    (id) =>
      id.startsWith('phrase.') || /^pattern\..+\.ex\.\d+$/.test(id),
    { message: 'id must start with phrase. or be pattern.<x>.ex.<n>' },
  );

const WordItemSchema = z.object({
  type: z.literal('word'),
  id: WORD_OR_VERB_LEMMA_ID,
  tl: z.string(),
  /** Feminine TL variant (set value cards / gendered adjectives). */
  tl_f: z.string().optional(),
  lemma: z.string().optional(),
  gender: z.enum(['m', 'f', 'n']).optional(),
  /** Digit for number picture-cards (present: cards, set_type number). */
  n: z.number().optional(),
  /** Legacy plural field; prefer plural_tl. */
  plural: z.string().optional(),
  /** Plural form in the target language (filled by future generations). */
  plural_tl: z.string().optional(),
  ar: z.string(),
  ar_f: z.string().optional(),
  say: z.string().optional(),
  ipa: z.string().optional(),
  pos: z.string().optional(),
  rank: z.number().optional(),
  media: MediaSchema.optional(),
  image: ItemImageLinkSchema.optional(),
  /** Example sentence TL, or an item id that resolves to one. */
  example: z.string().optional(),
  /** Simple MSA translation of the example sentence (when example is inline TL). */
  example_ar: z.string().optional(),
  /** Optional: item beyond the day's core list (max 2 per day). */
  extra: ExtraFlag,
  has_card: HasCardFlag,
  introduced_on_page: IntroducedOnPage,
});

const PhraseItemSchema = z.object({
  type: z.literal('phrase'),
  id: PhraseOrPatternExId,
  tl: z.string(),
  tl_f: z.string().optional(),
  ar: z.string(),
  ar_f: z.string().optional(),
  say: z.string().optional(),
  ipa: z.string().optional(),
  marks: z.array(MarkSchema).optional(),
  media: MediaSchema.optional(),
  image: ItemImageLinkSchema.optional(),
  /** When / where you say it — Egyptian. Required for every phrase. */
  context_eg: z.string().min(1),
  /** One key word from tl to hide in cloze practice. */
  cloze: z.string().min(1),
  audio: z.string().optional(),
  /** Learner says it vs hears it (barista/clerk). Default said. */
  role: z.enum(['said', 'heard']).optional(),
  /** Said reply that answers this heard phrase (or heard id this said replies to). */
  replies_to: z.string().optional(),
  /** Accepted alternate TL forms (never slash-joined into tl). */
  variant_tl: z.array(z.string()).optional(),
  /** Alternatives of each other (e.g. time-of-day greetings). */
  variant_group: z.string().optional(),
  /**
   * Code-built pattern example — usable in questions/formula, not flashcards/SRS.
   * Does not count toward the day's extra-item cap.
   */
  derived: z.boolean().optional(),
  /** Short Egyptian tag on real-world phrases (أسلوب مهذب، الحساب…). */
  tag: z.string().optional(),
  /** Category slug for real-world chips (order, pay, polite…). */
  category: z.string().optional(),
  /** Real-world exposure phrase — not core; cards only after per-user opt-in. */
  real_world: z.boolean().optional(),
  /** Item ids this phrase builds on (vocab-flow order / real_world uses). */
  uses: z.array(z.string().min(1)).optional(),
  extra: ExtraFlag,
  has_card: HasCardFlag,
  introduced_on_page: IntroducedOnPage,
});

const SentenceItemSchema = z.object({
  type: z.literal('sentence'),
  id: idPrefixed('sentence'),
  tl: z.string(),
  ar: z.string(),
  say: z.string().optional(),
  marks: z.array(MarkSchema).optional(),
  speaker: z.string().optional(),
  gloss: z.unknown().optional(),
  extra: ExtraFlag,
  has_card: HasCardFlag,
  introduced_on_page: IntroducedOnPage,
});

const FormItemSchema = z.object({
  type: z.literal('form'),
  id: z.string().min(1),
  lemma: z.string(),
  tense: TenseSchema,
  person: PersonSchema,
  tl: z.string(),
  stem: z.string().optional(),
  ending: z.string().optional(),
  irregular: z.boolean().optional(),
  say: z.string().optional(),
  extra: ExtraFlag,
  has_card: HasCardFlag,
  introduced_on_page: IntroducedOnPage,
});

/** Lemma card for core kind=verb — not a conjugated form id. */
const VerbLemmaId = z
  .string()
  .min(1)
  .refine((id) => /^verb\.[a-z_]+$/i.test(id) && !id.includes(':'), {
    message: 'id must be verb.<lemma> (no tense:person)',
  });

const VerbItemSchema = z.object({
  type: z.literal('verb'),
  id: VerbLemmaId,
  tl: z.string(),
  lemma: z.string().optional(),
  ar: z.string(),
  ar_f: z.string().optional(),
  say: z.string().optional(),
  ipa: z.string().optional(),
  /** Forms the day needs (from core forms_tl). */
  forms_tl: z.array(z.string().min(1)).optional(),
  media: MediaSchema.optional(),
  image: ItemImageLinkSchema.optional(),
  example: z.string().optional(),
  example_ar: z.string().optional(),
  extra: ExtraFlag,
  has_card: HasCardFlag,
  introduced_on_page: IntroducedOnPage,
});

export const PatternSlotKindSchema = z.enum([
  'word',
  'word_plural',
  'article_um_uma',
  'article_o_a',
  'article_os_as',
  'name',
  'number',
]);

/** Code-owned pattern template kinds — items job picks; code builds slots/examples. */
export const PatternKindSchema = z.enum([
  'article_def',
  'article_indef',
  'plural_def',
  'polite_request',
  'chamo_me',
]);

const PatternCommonMistakeSchema = z.object({
  wrong: z.string().min(1),
  right: z.string().min(1),
  why_eg: z.string().min(1),
});

/** Literal slot or typed hole (fills filled by code from today's words). */
export const PatternSlotSchema = z.union([
  z.object({ tl: z.string().min(1) }),
  z.object({
    name_eg: z.string().min(1).optional(),
    group: RtGroupSchema.optional(),
    kind: PatternSlotKindSchema.optional().default('word'),
    /** Word item ids that can fill this hole — code-owned for kind=word. */
    fills: z.array(z.string().min(1)).optional(),
    /** number hole: set ids to draw values from. */
    from: z.array(z.string().min(1)).optional(),
    /** number hole: minimum n when picking from sets. */
    min: z.number().optional(),
  }),
]);

const PatternItemSchema = z.object({
  type: z.literal('pattern'),
  id: z
    .string()
    .min(1)
    .refine(
      (id) => id.startsWith('pattern.') && !/\.ex\.\d+$/.test(id),
      { message: 'pattern id must start with pattern. and not be an .ex.N example' },
    ),
  /** Template kind — when set (or inferred from id), code overwrites slots. */
  kind: PatternKindSchema.optional(),
  slots: z.array(PatternSlotSchema).min(1),
  /** Derived example item ids (pattern.<x>.ex.<n>) or phrase ids. */
  examples: z.array(z.string().min(1)).min(1),
  /** Authored near-misses for fill_blank_choice / build_sentence. */
  common_mistakes: z.array(PatternCommonMistakeSchema).optional(),
  extra: ExtraFlag,
  /** Patterns never get flashcards. */
  has_card: HasCardFlag,
  introduced_on_page: IntroducedOnPage,
});

const SetValueSchema = z.object({
  tl: z.string().min(1),
  ar: z.string().min(1),
  tl_f: z.string().optional(),
  n: z.number().optional(),
  /** Word-set value id (flashcard); numbers omit. */
  id: z.string().min(1).optional(),
  /** Ready image link when generated; optional on pack. */
  image: ItemImageLinkSchema.optional(),
});

/** Code-owned related-words set (numbers | words) — values authored in the day spec. */
const SetItemSchema = z.object({
  type: z.literal('set'),
  id: z.string().min(1),
  set_type: z.enum(['number', 'words']),
  /** cards = one card per value + grid recap; grid (default) = one set step. */
  present: z.enum(['cards', 'grid']).optional(),
  ordered: z.boolean().optional().default(false),
  tl: z.string().min(1),
  ar: z.string().min(1).optional(),
  eg: z.string().optional(),
  note_eg: z.string().optional(),
  teach_eg: z.array(z.string().min(1)).optional(),
  values: z.array(SetValueSchema).min(1).max(13),
  image: ItemImageLinkSchema.optional(),
  extra: ExtraFlag,
  has_card: HasCardFlag,
  introduced_on_page: IntroducedOnPage,
});

export type PatternKind = z.infer<typeof PatternKindSchema>;
export type SetValue = z.infer<typeof SetValueSchema>;
export type SetItem = z.infer<typeof SetItemSchema>;

export const ItemSchema = z.discriminatedUnion('type', [
  WordItemSchema,
  PhraseItemSchema,
  SentenceItemSchema,
  FormItemSchema,
  PatternItemSchema,
  VerbItemSchema,
  SetItemSchema,
]);

export type Item = z.infer<typeof ItemSchema>;
export type Tense = z.infer<typeof TenseSchema>;
export type Person = z.infer<typeof PersonSchema>;
export type PatternSlot = z.infer<typeof PatternSlotSchema>;
