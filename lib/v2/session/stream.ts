import { streamText } from 'ai';
import {
  ANTHROPIC_NO_THINKING,
  getV2ChatModel,
  parseV2ChatModelSpec,
} from '@/lib/model';
import { applyChatOutputFixes } from '@/lib/v2/chat/outputFixes';
import { stripPtTransliteration } from '@/lib/v2/chat/parsePtSpans';
import { STREAM_TTFT_TIMEOUT_MS } from '@/lib/v2/chat/stream';
import { extractUsageTokenCounts } from '@/lib/v2/chat/usageTokens';
import { sessionCostDetails } from './prices';
import type { SessionMetrics, SessionRoute } from './types';

export type SessionStreamInput = {
  system: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  modelId: string;
  route: SessionRoute;
  sessionId: string;
  onDelta?: (chunk: string) => void;
};

export type SessionStreamResult = {
  text: string;
  metrics: SessionMetrics;
};

async function streamOnce(opts: SessionStreamInput): Promise<{
  text: string;
  ttftMs: number;
  totalMs: number;
  counts: ReturnType<typeof extractUsageTokenCounts>;
  abortedBeforeToken: boolean;
}> {
  const spec = parseV2ChatModelSpec(opts.modelId, null);
  const model = getV2ChatModel(opts.modelId);
  const started = Date.now();
  let ttftMs = -1;
  let text = '';
  let abortedBeforeToken = false;
  const abort = new AbortController();
  const ttftTimer = setTimeout(() => {
    if (ttftMs < 0) {
      abortedBeforeToken = true;
      abort.abort();
    }
  }, STREAM_TTFT_TIMEOUT_MS);

  try {
    const result = streamText({
      model,
      system: opts.system,
      messages: opts.messages,
      maxOutputTokens: opts.route === 'teach' ? 400 : 220,
      abortSignal: abort.signal,
      ...(spec.provider === 'anthropic'
        ? { providerOptions: ANTHROPIC_NO_THINKING }
        : {
            temperature: 0.6,
            providerOptions: {
              deepinfra: { prompt_cache_key: `v2-session-${opts.sessionId}` },
            },
          }),
    });
    for await (const chunk of result.textStream) {
      if (ttftMs < 0) {
        ttftMs = Date.now() - started;
        clearTimeout(ttftTimer);
      }
      text += chunk;
      opts.onDelta?.(chunk);
    }
    const usage = await Promise.resolve(result.usage).then(
      (u) => u,
      () => undefined,
    );
    return {
      text,
      ttftMs: ttftMs < 0 ? Date.now() - started : ttftMs,
      totalMs: Date.now() - started,
      counts: extractUsageTokenCounts(usage),
      abortedBeforeToken: abortedBeforeToken && !text.trim(),
    };
  } catch {
    return {
      text: '',
      ttftMs: Date.now() - started,
      totalMs: Date.now() - started,
      counts: extractUsageTokenCounts(undefined),
      abortedBeforeToken: true,
    };
  } finally {
    clearTimeout(ttftTimer);
  }
}

export async function streamSessionTurn(
  input: SessionStreamInput,
): Promise<SessionStreamResult> {
  let attempt = await streamOnce(input);
  if (attempt.abortedBeforeToken || !attempt.text.trim()) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    attempt = await streamOnce(input);
  }
  const text = applyChatOutputFixes(stripPtTransliteration(attempt.text));
  const cost = sessionCostDetails(input.modelId, {
    input_tokens: attempt.counts.inputTokens,
    output_tokens: attempt.counts.outputTokens,
    cached_input_tokens: attempt.counts.cachedInputTokens,
  });
  return {
    text,
    metrics: {
      model: input.modelId,
      route: input.route,
      reason: input.route,
      input_tokens: attempt.counts.inputTokens,
      output_tokens: attempt.counts.outputTokens,
      cached_input_tokens: attempt.counts.cachedInputTokens,
      ttft_ms: attempt.ttftMs,
      total_ms: attempt.totalMs,
      cost_usd: cost.usd,
      warnings: cost.warnings,
    },
  };
}
