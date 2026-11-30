import { streamText } from 'ai';
import {
  ANTHROPIC_NO_THINKING,
  getV2ChatModel,
  getV2ChatTeachModel,
  parseV2ChatModelSpec,
  parseV2ChatTeachModelSpec,
} from '@/lib/model';
import { estimateUsd } from '@/lib/v2/generation/lesson/prices';
import { stripPtTransliteration } from './parsePtSpans';
import { isTeachRequest } from './teachRequest';
import type { ChatMessage, ChatTurnMetrics } from './types';

const HISTORY_LIMIT = 30;

export function messagesForModel(
  messages: ChatMessage[],
): Array<{ role: 'user' | 'assistant'; content: string }> {
  return messages.slice(-HISTORY_LIMIT).map((m) => ({
    role: m.role,
    content: m.text,
  }));
}

export type StreamChatTurnInput = {
  system: string;
  learnerLine: string;
  messages: ChatMessage[];
  /** Latest learner text — used for teach-request routing. */
  learnerText?: string;
  /** Non-prod / acceptance overrides (DeepInfra or Anthropic model ids). */
  chatModelOverride?: string | null;
  teachModelOverride?: string | null;
  onDelta?: (chunk: string) => void;
};

export type StreamChatTurnResult = {
  text: string;
  metrics: ChatTurnMetrics;
};

/**
 * One streamed free-chat turn. System = nour.system.md + learner line.
 * History = last 30 messages. Plain text only.
 * Teaching requests use V2_CHAT_TEACH_MODEL when set.
 */
export async function streamChatTurn(
  input: StreamChatTurnInput,
): Promise<StreamChatTurnResult> {
  const learnerText =
    input.learnerText ??
    [...input.messages].reverse().find((m) => m.role === 'user')?.text ??
    '';
  const teach = isTeachRequest(learnerText);
  const spec = teach
    ? parseV2ChatTeachModelSpec(input.teachModelOverride)
    : parseV2ChatModelSpec(input.chatModelOverride, process.env.V2_CHAT_MODEL);
  const model = teach
    ? getV2ChatTeachModel(input.teachModelOverride)
    : getV2ChatModel(input.chatModelOverride);

  const system = `${input.system}\n\n${input.learnerLine}`;
  const history = messagesForModel(input.messages);

  const started = Date.now();
  let ttftMs = -1;
  let text = '';

  const result = streamText({
    model,
    system,
    messages: history,
    maxOutputTokens: 220,
    ...(spec.provider === 'anthropic'
      ? { providerOptions: ANTHROPIC_NO_THINKING }
      : { temperature: 0.6 }),
  });

  for await (const chunk of result.textStream) {
    if (ttftMs < 0) ttftMs = Date.now() - started;
    text += chunk;
    input.onDelta?.(chunk);
  }
  if (!text.trim()) {
    const full = await result.text;
    if (full?.trim()) {
      text = full;
      if (ttftMs < 0) ttftMs = Date.now() - started;
      input.onDelta?.(full);
    }
  }
  if (ttftMs < 0) ttftMs = Date.now() - started;

  const usage = await result.usage;
  const totalMs = Date.now() - started;
  const usd = estimateUsd(spec.provider, spec.modelId, {
    input_tokens: usage?.inputTokens,
    output_tokens: usage?.outputTokens,
  });

  console.info(
    JSON.stringify({
      tag: 'v2_chat_turn_cost',
      model: spec.modelId,
      label: spec.label,
      provider: spec.provider,
      teach,
      ttft_ms: ttftMs,
      total_ms: totalMs,
      input_tokens: usage?.inputTokens ?? null,
      output_tokens: usage?.outputTokens ?? null,
      usd_estimate: usd,
    }),
  );

  return {
    text: stripPtTransliteration(text),
    metrics: {
      ttft_ms: ttftMs,
      total_ms: totalMs,
      input_tokens: usage?.inputTokens ?? null,
      output_tokens: usage?.outputTokens ?? null,
      model: spec.modelId,
      usd_estimate: usd,
      teach,
    },
  };
}
