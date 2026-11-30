export const LIBRARY_LANG = 'pt-PT';

export const LIBRARY_TYPES = ['story', 'podcast'] as const;
export type LibraryType = (typeof LIBRARY_TYPES)[number];

/** Episode format (14e §2). Drives script beats; layout comes from layoutFromFormat. */
export const LIBRARY_FORMATS = [
  'situation',
  'gym',
  'queue',
  'phone_call',
  'chat',
  'radio',
  'class',
] as const;
export type LibraryFormat = (typeof LIBRARY_FORMATS)[number];

export type LibraryLayout = 'stage' | 'transcript';

/** 14f §1: phone_call and chat use the stage player; everything else transcript. */
export function layoutFromFormat(format: LibraryFormat): LibraryLayout {
  return format === 'phone_call' || format === 'chat' ? 'stage' : 'transcript';
}

/** Closed delivery list (14e §4.2). */
export const LINE_DELIVERIES = [
  'neutral',
  'happy',
  'laughing',
  'surprised',
  'tired',
  'annoyed',
  'whisper',
  'excited',
  'hesitant',
] as const;
export type LineDelivery = (typeof LINE_DELIVERIES)[number];

export type PauseBefore = 'short' | 'normal' | 'long';

/** CSS variable name for a cast accent (hex lives only in v2.css). */
export type CastAccentToken =
  | 'var(--color-v2-cast-a)'
  | 'var(--color-v2-cast-b)'
  | 'var(--color-v2-primary-strong)'
  | 'var(--color-v2-attention)';

export type LibraryCastMember = {
  key: string;
  name_tl: string;
  name_ar?: string;
  learner?: boolean;
  /** Theme token for highlight / waveform / underline. */
  accent: CastAccentToken;
};

export type LibraryLineTiming = {
  start: number;
  end: number;
};

export type LibraryTokenTiming = LibraryLineTiming & {
  text: string;
  /** Starred for word chip (14f §8). */
  key?: boolean;
  say?: string;
  meaning_ar?: string;
  lemma?: string;
};

export type LibraryLine = {
  tl: string;
  ar: string;
  speaker: string;
  delivery?: LineDelivery;
  cut?: boolean;
  backchannel?: boolean;
  pause_before?: PauseBefore;
  beat?: number;
  timing: LibraryLineTiming;
  tokens: LibraryTokenTiming[];
};

export type LibraryEpisodeView = {
  slug: string;
  type: LibraryType;
  format: LibraryFormat;
  layout: LibraryLayout;
  target_level: number;
  title_tl: string;
  title_ar: string;
  intro_eg?: string;
  hook_line: number;
  cast: LibraryCastMember[];
  lines: LibraryLine[];
  /** Learner line indexes for end-screen phrases (optional). */
  keep_line_indexes?: number[];
  questions?: { eg: string }[];
  /** Portrait URLs keyed by cast key; missing → initials. */
  portraits?: Record<string, string | null>;
};

/** Fixed stage order (14d §1). */
export const LIBRARY_STAGES = [
  'brief',
  'script',
  'tokens',
  'review',
  'voices',
  'audio',
  'images',
  'publish',
] as const;
export type LibraryStage = (typeof LIBRARY_STAGES)[number];

export const STAGE_STATUSES = {
  brief: ['draft', 'approved'],
  script: ['none', 'generating', 'ready', 'failed'],
  tokens: ['none', 'generating', 'ready', 'failed'],
  review: ['open', 'approved'],
  voices: ['missing', 'ok'],
  audio: ['none', 'estimated', 'building', 'ready', 'partial', 'failed'],
  images: ['none', 'queued', 'partial', 'ready'],
  publish: ['draft', 'published', 'hidden'],
} as const satisfies Record<LibraryStage, readonly string[]>;

export type StageStatus<S extends LibraryStage = LibraryStage> =
  (typeof STAGE_STATUSES)[S][number];

export type StageState<S extends LibraryStage = LibraryStage> = {
  status: StageStatus<S>;
  /** Matches v2 library episode stage subdoc (`Date` in Mongo). */
  updated_at?: Date | null;
  stale: boolean;
  stale_reason?: string | null;
};

export type EpisodeStages = { [S in LibraryStage]: StageState<S> };

/** Admin list filter buckets (14d §2.1). */
export const STAGE_BUCKETS = [
  'needs_review',
  'needs_audio',
  'ready_to_publish',
  'published',
] as const;
export type StageBucket = (typeof STAGE_BUCKETS)[number];

export type VoiceKind = 'cast' | 'pool' | 'narrator' | 'learner_f';

export type BriefCastRow = {
  voice_key: string;
  role_eg: string;
  learner: boolean;
  /** Theme token for stage highlight (14f). */
  accent?: CastAccentToken;
};

export type BriefMoment = {
  id: string;
  eg: string;
  direction: string;
  must_say: string;
  bank_id: string | null;
};

/** Shape of one file in content/v2/library/briefs. */
export type BriefSeed = {
  target_lang: string;
  number: number;
  slug: string;
  type: LibraryType;
  format?: LibraryFormat;
  layout?: LibraryLayout;
  target_level: number;
  intro_eg: string;
  cast: BriefCastRow[];
  places: string[];
  beats: string[];
  must_have_phrases: string[];
  moments: BriefMoment[];
  linked_episode: string | null;
  notes_admin?: string;
  sort_order: number;
};

export type VoiceSeed = {
  key: string;
  who?: string;
  gender?: 'm' | 'f';
  age_feel?: string;
  kind: VoiceKind;
  /** Env var holding the ElevenLabs id (ids never stored in content). */
  env_key?: string;
  role?: string;
  accent?: string;
  /** @deprecated Resolved from env at runtime; kept optional for old Mongo docs. */
  elevenlabs_voice_id?: string;
  stability?: unknown;
  similarity?: unknown;
  style?: unknown;
  approved: boolean;
};

export type MomentSeed = {
  id: string;
  place: string;
  eg: string;
  must_say: string;
  archived: boolean;
};

export type SettingsSeed = {
  target_lang: string;
  model?: unknown;
  output_format?: unknown;
  monthly_char_limit?: unknown;
  speed_by_level: Record<string, unknown>;
  check_script_text: string;
};

export type LibrarySeed = {
  target_lang: string;
  briefs: BriefSeed[];
  voices: VoiceSeed[];
  moments: MomentSeed[];
  settings: SettingsSeed;
};
