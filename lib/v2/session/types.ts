export type SessionStatus = 'active' | 'closed';
export type SessionRoute = 'chat' | 'teach' | 'director' | 'correct';
export type AddressForm = 'male' | 'female';

export type SessionCard = {
  tl: string;
  meaning_ar: string;
  concept_en: string;
  image_url: string | null;
};

export type SessionCorrection = {
  severity: string;
  corrected_tl: string;
  original: string;
  note_eg?: string;
  ar?: string;
};

export type SessionDrop = {
  reason: string;
  line: string;
};

export type SessionMetrics = {
  model: string;
  route: SessionRoute;
  reason?: string;
  input_tokens: number | null;
  output_tokens: number | null;
  cached_input_tokens: number | null;
  ttft_ms: number;
  total_ms: number;
  cost_usd: number | null;
  warnings?: string[];
};

export type SessionMessage = {
  role: 'user' | 'assistant';
  text: string;
  at: string;
  translation_ar?: string | null;
  cards?: SessionCard[];
  correction?: SessionCorrection | null;
  metrics?: SessionMetrics;
  drops?: SessionDrop[];
  scripted?: string;
};

export type WordFact = {
  tl: string;
  heard: number;
  used: number;
  struggled: boolean;
  recalled: boolean;
  shown: boolean;
};

export type SessionEvent = {
  kind: 'not_understood' | 'arabic_only' | 'topic_change';
  turn: number;
  text: string;
};

export type PlanWord = {
  tl: string;
  meaning_ar: string;
  concept_en: string;
};

export type BlockPlan = {
  focus: string;
  introduce: PlanWord[];
  recall: string[];
  revisit: string | null;
};

export type LearnerFact = {
  text: string;
  /** Namespaced as `session_id:index`. Older notebooks may still store a number. */
  source_index: string;
};

export type OpeningPath = 'followup_model' | 'followup_template' | 'first_session';

export type OpeningCheck = {
  name: string;
  ok: boolean;
  reason: string;
};

export type OpeningDiag = {
  notebook_found: boolean;
  facts_count: number;
  attempted: boolean;
  raw: string;
  checks: OpeningCheck[];
  path: OpeningPath;
};

export type DirectorDecision = 'stay' | 'next_layer' | 'extend' | 'wrap';

export type DirectorNotebook = {
  summary: string;
  learner_facts: LearnerFact[];
  block_plan: BlockPlan;
  style_notes: string[];
  progress_notes?: string;
};

export type DirectorLog = {
  trigger: string;
  input_tokens: number | null;
  output: unknown;
  validation: string;
  applied_from_turn: number | null;
  invented_fact_drops: LearnerFact[];
  decision?: DirectorDecision | null;
  skipped?: boolean;
};

export type SessionEndSummary = {
  used: string[];
  heard: string[];
  recalled: string[];
  weak_points: string[];
  next_topic: string;
};

export type NourSession = {
  id: string;
  user_id: string;
  topic: string;
  layer_index: number;
  messages: SessionMessage[];
  status: SessionStatus;
  word_facts: WordFact[];
  corrections: SessionCorrection[];
  events: SessionEvent[];
  notebook: DirectorNotebook;
  metrics: SessionMetrics[];
  director_logs: DirectorLog[];
  drops: SessionDrop[];
  end_summary: SessionEndSummary | null;
  day_key: string;
  day_learner_count: number;
  nour_reply_count: number;
  not_understood_in_block: number;
  arabic_only_streak: number;
  last_director_message_index: number;
  pending_director: DirectorNotebook | null;
  pending_director_decision: DirectorDecision | null;
  pending_director_log: DirectorLog | null;
  director_skip_streak: number;
  recall_armed_at: number | null;
  weak_points_written: boolean;
  follow_up: boolean;
  blocks_in_layer: number;
  opening_diag?: OpeningDiag | null;
  last_build_tl?: string | null;
  last_early_director_turn?: number | null;
  truncated_count?: number;
};
