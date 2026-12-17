/**
 * OpenAI-compatible client for v2 lesson-generation jobs (DeepInfra Kimi and Qwen).
 * Uses @ai-sdk/openai-compatible with forced tool calling + JSON parse.
 */
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { generateText, tool } from 'ai';
import { z } from 'zod';
import {
  extractJson,
  JSON_OUTPUT_RULES,
  type CallClaudeJsonOptions,
  type ClaudeJsonResult,
  type ClaudeSystemBlock,
  type ClaudeTokenUsage,
} from './claudeClient';
import {
  openaiCompatibleApiKey,
  openaiCompatibleBaseUrl,
} from '@/lib/v2/generation/lesson/models';

function flattenSystem(
  systemPrompt: string,
  blocks?: ClaudeSystemBlock[],
): string {
  if (blocks?.length) {
    const parts = blocks.map((b) => b.text);
    if (!parts.some((p) => p.includes('JSON OUTPUT RULES'))) {
      parts.push(JSON_OUTPUT_RULES);
    }
    return parts.join('\n\n');
  }
  return [systemPrompt, JSON_OUTPUT_RULES].filter(Boolean).join('\n\n');
}

function makeProvider() {
  const apiKey = openaiCompatibleApiKey();
  if (!apiKey) {
    throw new Error(
      'V2_OPENAI_COMPAT_API_KEY or DEEPINFRA_API_KEY is not set',
    );
  }
  const baseURL = openaiCompatibleBaseUrl();
  return createOpenAICompatible({
    name: 'v2-openai-compatible',
    baseURL,
    apiKey,
    fetch: async (url, init) => {
      if (init?.body && typeof init.body === 'string') {
        try {
          const body = JSON.parse(init.body) as Record<string, unknown>;
          const model = typeof body.model === 'string' ? body.model : '';
          // Qwen3 thinks by default and burns the token budget. Kimi requests
          // stay unmodified.
          if (/qwen/i.test(model)) {
            body.chat_template_kwargs = { enable_thinking: false };
          }
          return fetch(url, { ...init, body: JSON.stringify(body) });
        } catch {
          // fall through
        }
      }
      return fetch(url, init);
    },
  });
}

/** Loose zod schema when caller only has JSON Schema; accept any object. */
const AnyObjectSchema = z.record(z.string(), z.unknown());

export function isToolChoiceMissError(err: unknown): boolean {
  if (err == null) return false;
  const msg = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error ? err.name : '';
  return (
    name === 'AI_ToolChoiceViolationError' ||
    /ToolChoiceViolation/i.test(name) ||
    /did not contain a call to the required tool/i.test(msg) ||
    /required tool/i.test(msg)
  );
}

/** Best-effort JSON recovery from SDK error payloads / text. */
export function recoverJsonFromToolMiss(err: unknown): unknown | null {
  const o = typeof err === 'object' && err ? (err as Record<string, unknown>) : null;
  const candidates: string[] = [];
  if (err instanceof Error && err.message) candidates.push(err.message);
  if (o) {
    const content = o.content;
    if (Array.isArray(content)) {
      for (const part of content) {
        if (!part || typeof part !== 'object') continue;
        const p = part as Record<string, unknown>;
        if (typeof p.text === 'string' && p.text.trim()) candidates.push(p.text);
        if (p.type === 'tool-call' && p.input != null) {
          return typeof p.input === 'string'
            ? extractJson(p.input)
            : p.input;
        }
        if (p.type === 'tool-call' && typeof p.args === 'string') {
          try {
            return extractJson(p.args);
          } catch {
            /* ignore */
          }
        }
      }
    }
    for (const key of ['text', 'response', 'value', 'cause']) {
      const v = o[key];
      if (typeof v === 'string' && v.trim()) candidates.push(v);
      else if (v && typeof v === 'object') {
        try {
          candidates.push(JSON.stringify(v));
        } catch {
          /* ignore */
        }
      }
    }
  }
  for (const c of candidates) {
    try {
      const data = extractJson(c);
      if (data && typeof data === 'object') return data;
    } catch {
      /* try next */
    }
  }
  return null;
}

export async function callOpenAICompatibleJson(
  systemPrompt: string,
  userPrompt: string,
  opts: CallClaudeJsonOptions & { model: string; zodSchema?: z.ZodType } = {
    model: '',
  },
): Promise<ClaudeJsonResult> {
  if (!opts.model) {
    throw new Error('callOpenAICompatibleJson requires opts.model');
  }
  const provider = makeProvider();
  const model = provider.chatModel(opts.model);
  const tokens = opts.maxTokens ?? 8_000;
  const started = Date.now();
  const system = flattenSystem(systemPrompt, opts.systemBlocks);

  const toolName = opts.tool?.name ?? 'submit_result';
  const schema = opts.zodSchema ?? AnyObjectSchema;
  // Claude on DeepInfra rejects forced tool_choice (same as Anthropic 5.5).
  const plainJson = /claude|anthropic\//i.test(opts.model);

  const toolReminder = `\n\nYou MUST call the tool '${toolName}' exactly once. No prose outside the tool call.`;

  async function runOnce(prompt: string) {
    if (plainJson) {
      return generateText({
        model,
        maxOutputTokens: tokens,
        temperature: 0.2,
        system,
        prompt: `${prompt}\n\nReply with ONE JSON object only.`,
      });
    }
    return generateText({
      model,
      maxOutputTokens: tokens,
      temperature: 0.2,
      system,
      prompt,
      tools: {
        [toolName]: tool({
          description:
            opts.tool?.description ??
            'Submit the structured JSON result for this stage. Call exactly once.',
          inputSchema: schema,
        }),
      },
      toolChoice: { type: 'tool', toolName },
    });
  }

  function finishFromResult(
    result: Awaited<ReturnType<typeof generateText>>,
  ): ClaudeJsonResult {
    const durationMs = Date.now() - started;
    const usage: ClaudeTokenUsage = {
      input_tokens: result.usage?.inputTokens ?? 0,
      output_tokens: result.usage?.outputTokens ?? 0,
    };

    console.info(
      `[v2-gen:call] ${opts.label ?? 'openai-compatible'} ${durationMs}ms in=${usage.input_tokens} out=${usage.output_tokens} model=${opts.model}`,
    );

    if (!plainJson) {
      const toolParts = result.toolCalls ?? [];
      const match =
        toolParts.find((t) => t.toolName === toolName) ?? toolParts[0];
      if (match && 'input' in match) {
        return {
          data: match.input,
          model: opts.model,
          durationMs,
          usage,
          label: opts.label,
        };
      }
    }

    const text = result.text?.trim() ?? '';
    if (!text) {
      throw new Error(
        'parse_error: Unexpected openai-compatible response (no tool call or text)',
      );
    }
    return {
      data: extractJson(text),
      model: opts.model,
      durationMs,
      usage,
      label: opts.label,
    };
  }

  try {
    const result = await runOnce(userPrompt);
    return finishFromResult(result);
  } catch (err) {
    if (!isToolChoiceMissError(err)) throw err;

    console.warn(
      `[v2-gen:call] tool_miss label=${opts.label ?? toolName} retrying once`,
    );
    try {
      const result = await runOnce(`${userPrompt}${toolReminder}`);
      return finishFromResult(result);
    } catch (err2) {
      const recovered = recoverJsonFromToolMiss(err2) ?? recoverJsonFromToolMiss(err);
      if (recovered != null) {
        console.warn(
          `[v2-gen:call] tool_miss recovered JSON label=${opts.label ?? toolName}`,
        );
        return {
          data: recovered,
          model: opts.model,
          durationMs: Date.now() - started,
          usage: { input_tokens: 0, output_tokens: 0 },
          label: opts.label,
        };
      }
      const msg = err2 instanceof Error ? err2.message : String(err2);
      throw new Error(
        `parse_error: Model response did not contain a call to the required tool '${toolName}'. ${msg}`,
      );
    }
  }
}
