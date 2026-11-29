import { streamText } from 'ai';
import {
  ANTHROPIC_NO_THINKING,
  getChatModel,
  getConvoModel,
  parseConvoModelSpec,
} from '@/lib/model';
import { estimateConvoPromptTokens } from '@/lib/v2/convo/prompt';
import { estimateUsd } from '@/lib/v2/generation/lesson/prices';
import type { ConvoStreamModel, ConvoStreamModelResult } from './types';

function withRegen(prompt: string, reason?: string): string {
  if (!reason) return prompt;
  return `${prompt}\n\n### regenerate\n${reason}`;
}

/**
 * Live model streamer (AI SDK + `V2_CONVO_MODEL` / override).
 * Prefer `stream` for tag-early handling; `complete` buffers.
 * Scenes (FINAL SPEC §3): always `getChatModel()`, no Haiku A/B.
 */
export function createLiveConvoStreamModel(opts?: {
  modelOverride?: string | null;
  /** Scenes: force getChatModel() (ignore override / Haiku). */
  sceneMode?: boolean;
}): ConvoStreamModel {
  const spec = opts?.sceneMode
    ? parseConvoModelSpec('qwen')
    : parseConvoModelSpec(opts?.modelOverride);
  return {
    async complete(input) {
      return this.stream!({
        ...input,
      });
    },
    async stream(input) {
      const started = Date.now();
      let ttftMs = -1;
      let text = '';
      // Haiku/Anthropic rejects temperature on some models; passing it can
      // yield empty streams. Only set temperature for non-Anthropic.
      const useTemperature = spec.provider !== 'anthropic';
      const result = streamText({
        model: opts?.sceneMode
          ? getChatModel()
          : getConvoModel(opts?.modelOverride),
        system: input.system,
        prompt: withRegen(input.prompt, input.regenerateReason),
        ...(useTemperature ? { temperature: 0.4 } : {}),
        maxOutputTokens: input.maxTokens ?? (opts?.sceneMode ? 80 : 48),
        ...(spec.provider === 'anthropic'
          ? { providerOptions: ANTHROPIC_NO_THINKING }
          : {}),
      });

      for await (const chunk of result.textStream) {
        if (ttftMs < 0) ttftMs = Date.now() - started;
        text += chunk;
        input.onChunk?.(chunk);
      }
      // Some Anthropic streams yield no deltas but still fill `text`.
      if (!text.trim()) {
        const full = await result.text;
        if (full?.trim()) {
          text = full;
          if (ttftMs < 0) ttftMs = Date.now() - started;
          input.onChunk?.(full);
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
          tag: 'v2_convo_turn_cost',
          model: spec.modelId,
          label: spec.label,
          provider: spec.provider,
          ttft_ms: ttftMs,
          total_ms: totalMs,
          input_tokens: usage?.inputTokens ?? null,
          output_tokens: usage?.outputTokens ?? null,
          usd_estimate: usd,
        }),
      );
      return {
        text,
        ttftMs,
        usage: {
          inputTokens: usage?.inputTokens,
          outputTokens: usage?.outputTokens,
          cachedInputTokens: undefined,
        },
      };
    },
  };
}

/**
 * Deterministic stub for tests: returns a fixed `[id] reaction` string,
 * optionally split across onChunk callbacks.
 */
export function createStubConvoStreamModel(opts: {
  /** Map from first candidate id → full model output (tag + reaction). */
  byCandidate?: (candidateIds: string[], prompt: string) => string;
  /** Split output into these chunks when streaming (tests tag split). */
  chunks?: string[];
}): ConvoStreamModel & {
  lastPrompt: string | null;
  calls: number;
} {
  const state = { lastPrompt: null as string | null, calls: 0 };

  async function run(
    input: {
      system: string;
      prompt: string;
      regenerateReason?: string;
      onChunk?: (chunk: string) => void;
    },
    candidateIdsFromPrompt: string[],
  ): Promise<ConvoStreamModelResult> {
    state.calls += 1;
    state.lastPrompt = withRegen(input.prompt, input.regenerateReason);
    let text =
      opts.byCandidate?.(candidateIdsFromPrompt, state.lastPrompt) ??
      (candidateIdsFromPrompt[0]
        ? `[${candidateIdsFromPrompt[0]}] Perfeito!`
        : 'Perfeito!');
    // Batch 9 free reactions need an AR: line; stubs get a default if missing.
    if (!/\bAR:/i.test(text)) {
      text = `${text.trim()}\nAR: حسناً.`;
    }
    const pieces =
      opts.chunks && opts.chunks.length > 0
        ? opts.chunks
        : [text];
    // If chunks provided as partials of a different string, prefer joining them.
    const joined = opts.chunks?.length ? opts.chunks.join('') : text;
    const started = Date.now();
    let ttftMs = -1;
    for (const piece of pieces) {
      if (ttftMs < 0) ttftMs = Date.now() - started;
      input.onChunk?.(piece);
    }
    if (ttftMs < 0) ttftMs = 0;
    const full = opts.chunks?.length ? joined : text;
    const inputTokens = estimateConvoPromptTokens(
      `${input.system}\n${input.prompt}`,
    );
    return {
      text: full,
      ttftMs,
      usage: {
        inputTokens,
        outputTokens: estimateConvoPromptTokens(full),
        cachedInputTokens: estimateConvoPromptTokens(input.system),
      },
    };
  }

  function parseCandidateIds(prompt: string): string[] {
    const block = prompt.match(/### 4\. candidates\n([\s\S]*?)(?=\n### |\n*$)/);
    if (!block) return [];
    const ids: string[] = [];
    for (const line of block[1].split('\n')) {
      const m = line.match(/^\[([^\]]+)\]/);
      if (m) ids.push(m[1]);
    }
    return ids;
  }

  const model: ConvoStreamModel & {
    lastPrompt: string | null;
    calls: number;
  } = {
    get lastPrompt() {
      return state.lastPrompt;
    },
    get calls() {
      return state.calls;
    },
    async complete(input) {
      return run(input, parseCandidateIds(input.prompt));
    },
    async stream(input) {
      return run(input, parseCandidateIds(input.prompt));
    },
  };
  return model;
}
