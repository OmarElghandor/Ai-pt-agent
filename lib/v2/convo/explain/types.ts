import type { RtSegment } from '@/lib/v2/rt';
import type { ExplainKind } from '@/lib/v2/convo/sideChannel/explainRequest';

export type ExplainTableRow = {
  person: string;
  tl: string;
  irregular?: boolean;
  group?: 'verb' | 'neutral';
};

export type ExplainMistakePair = {
  wrong: string;
  right: string;
  note_eg?: string;
};

export type ExplainCompareCol = {
  title: string;
  lines: string[];
};

export type ExplainCardData = {
  kind: ExplainKind;
  /** Main sentence (howto) or rule headline (rule/why). */
  sentence_tl: string;
  meaning_eg: string;
  /** Why — rich text segments (coloured parts). Never includes `say`. */
  why_rt: RtSegment[];
  /** Extra example sentence. */
  example_tl?: string;
  example_eg?: string;
  /** Conjugation table (5 rows) when grounded on a verified verb. */
  table?: ExplainTableRow[];
  /** Formula line e.g. «à = a + a». */
  formula?: string;
  /** Two-column compare. */
  compare?: [ExplainCompareCol, ExplainCompareCol];
  mistake?: ExplainMistakePair;
  /** Prompt for a quick try. */
  try_eg?: string;
  try_tl?: string;
  /** Audio key for the sentence (no say). */
  audio_key?: string;
  /** Lemma when a verified table was attached. */
  lemma?: string;
  /** True when this came from cache. */
  from_cache?: boolean;
};

export type ExplainCallerInput = {
  question: string;
  kind: ExplainKind;
  level: number;
  last3: string[];
  grounding: string;
  retryNote?: string;
};

/** Raw JSON from the model before validate/fix. */
export type ExplainModelRaw = {
  sentence_tl?: string;
  meaning_eg?: string;
  why_eg?: string;
  why_parts?: Array<{ text: string; group?: string }>;
  example_tl?: string;
  example_eg?: string;
  table?: Array<{ person?: string; tl?: string; irregular?: boolean }>;
  formula?: string;
  compare?: Array<{ title?: string; lines?: string[] }>;
  mistake?: { wrong?: string; right?: string; note_eg?: string };
  try_eg?: string;
  try_tl?: string;
  lemma?: string;
  say?: string; // must be stripped
};

export type ExplainCaller = (
  input: ExplainCallerInput,
) => Promise<ExplainModelRaw>;
