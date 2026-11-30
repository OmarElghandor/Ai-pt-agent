export type ChatRole = 'user' | 'assistant';

export type ChatMessage = {
  role: ChatRole;
  text: string;
  at: string;
};

export type ChatSessionStatus = 'open' | 'closed';

export type ChatSession = {
  id: string;
  user_id: string;
  status: ChatSessionStatus;
  messages: ChatMessage[];
  /** Learner messages counted toward the daily cap (UTC day). */
  day_key: string;
  day_learner_count: number;
  created_at: string;
  updated_at: string;
};

export type ChatTurnMetrics = {
  ttft_ms: number;
  total_ms: number;
  input_tokens: number | null;
  output_tokens: number | null;
  /** Model id actually used for this turn (chat or teach). */
  model: string;
  usd_estimate: number | null;
  /** True when V2_CHAT_TEACH_MODEL routed this turn. */
  teach?: boolean;
};

export type ChatStreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; reply: string; metrics: ChatTurnMetrics; session_id: string }
  | { type: 'error'; message: string };
