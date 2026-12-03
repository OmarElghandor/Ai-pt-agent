import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { LanguageModel } from 'ai';

/**
 * DeepInfra OpenAI-compatible provider.
 * Qwen3.5 has thinking ON by default — without enable_thinking:false the
 * model spends its token budget on reasoning_content and returns empty content.
 * Injected via custom fetch so the field always reaches the wire.
 */
const deepinfra = createOpenAICompatible({
  name: 'deepinfra',
  baseURL: 'https://api.deepinfra.com/v1/openai',
  apiKey: process.env.DEEPINFRA_API_KEY ?? '',
  fetch: async (url, init) => {
    if (init?.body && typeof init.body === 'string') {
      try {
        const body = JSON.parse(init.body) as Record<string, unknown>;
        const model = String(body.model ?? '');
        // Most Qwen3* SKUs default thinking ON and return empty/slow content
        // unless enable_thinking:false. Exception: Qwen3-235B-A22B-Instruct-2507
        // returns whitespace-only when that flag is forced.
        if (!/Qwen3-235B-A22B-Instruct-2507/i.test(model)) {
          body.chat_template_kwargs = { enable_thinking: false };
        }
        return fetch(url, { ...init, body: JSON.stringify(body) });
      } catch {
        // fall through with original body
      }
    }
    return fetch(url, init);
  },
});

export function getClassifierModel(): LanguageModel {
  // Qwen2.5-32B-Instruct is no longer served. Qwen3-32B is the mid-size
  // replacement; the provider fetch keeps thinking off.
  const modelId =
    process.env.DEEPINFRA_CLASSIFIER_MODEL ?? 'Qwen/Qwen3-32B';
  return deepinfra(modelId);
}

export function getChatModel(): LanguageModel {
  const provider = process.env.MODEL_PROVIDER ?? 'deepinfra';
  const modelId =
    process.env.DEEPINFRA_MODEL ?? 'Qwen/Qwen3.5-35B-A3B';

  if (provider === 'gemini') {
    // Placeholder for A/B — wire @ai-sdk/google when needed
    console.warn(
      '[model] MODEL_PROVIDER=gemini requested but DeepInfra is the active path; using',
      modelId,
    );
  }

  return deepinfra(modelId);
}

export type ConvoModelSpec = {
  provider: 'deepinfra' | 'anthropic';
  modelId: string;
  label: string;
};

/**
 * Haiku 5.5 defaults to adaptive thinking and can burn the whole
 * maxOutputTokens budget on reasoning (empty / truncated text).
 * Pass on every Anthropic generateText / streamText call.
 */
export const ANTHROPIC_NO_THINKING = {
  anthropic: { thinking: { type: 'disabled' as const } },
};

const DEFAULT_CONVO_QWEN = 'Qwen/Qwen3.5-35B-A3B';
const DEFAULT_CONVO_HAIKU = 'claude-haiku-5-5';

/**
 * Parse `V2_CONVO_MODEL` (`deepinfra:…` | `anthropic:…` | bare model id).
 * Cookie / body override may pass the same string (dev A/B).
 */
export function parseConvoModelSpec(raw?: string | null): ConvoModelSpec {
  const s = (raw ?? process.env.V2_CONVO_MODEL ?? '').trim();
  if (!s) {
    return {
      provider: 'deepinfra',
      modelId: process.env.DEEPINFRA_MODEL ?? DEFAULT_CONVO_QWEN,
      label: 'qwen',
    };
  }
  const lower = s.toLowerCase();
  if (lower === 'qwen' || lower === 'deepinfra') {
    return {
      provider: 'deepinfra',
      modelId: process.env.DEEPINFRA_MODEL ?? DEFAULT_CONVO_QWEN,
      label: 'qwen',
    };
  }
  if (lower === 'haiku' || lower === 'anthropic' || lower === 'claude') {
    return {
      provider: 'anthropic',
      modelId:
        process.env.CLAUDE_HAIKU_MODEL?.trim() || DEFAULT_CONVO_HAIKU,
      label: 'haiku',
    };
  }
  const colon = s.indexOf(':');
  if (colon > 0) {
    const provider = s.slice(0, colon).trim().toLowerCase();
    const modelId = s.slice(colon + 1).trim();
    if (provider === 'anthropic' || provider === 'claude') {
      return {
        provider: 'anthropic',
        modelId: modelId || DEFAULT_CONVO_HAIKU,
        label: 'haiku',
      };
    }
    return {
      provider: 'deepinfra',
      modelId: modelId || DEFAULT_CONVO_QWEN,
      label: 'qwen',
    };
  }
  if (/^claude/i.test(s) || /haiku/i.test(s)) {
    return { provider: 'anthropic', modelId: s, label: 'haiku' };
  }
  return { provider: 'deepinfra', modelId: s, label: 'qwen' };
}

/** Character / free-talk model (v4 V7). Override with `V2_CONVO_MODEL` or `override`. */
export function getConvoModel(override?: string | null): LanguageModel {
  const spec = parseConvoModelSpec(override);
  if (spec.provider === 'anthropic') {
    const anthropic = createAnthropic({
      apiKey: process.env.ANTHROPIC_API_KEY ?? '',
    });
    return anthropic(spec.modelId) as LanguageModel;
  }
  return deepinfra(spec.modelId);
}

/** Side-channel coach model. Rare calls — override with V2_COACH_MODEL. */
export function getCoachModel(): LanguageModel {
  const modelId =
    process.env.V2_COACH_MODEL?.trim() ||
    process.env.DEEPINFRA_MODEL ||
    'Qwen/Qwen3.5-35B-A3B';
  return deepinfra(modelId);
}

/**
 * Explain-card model (v5). Accuracy over cost — default Haiku.
 * Override with `V2_EXPLAIN_MODEL` (`anthropic:…` / `haiku` / DeepInfra id).
 */
export function getExplainModel(override?: string | null): LanguageModel {
  const raw =
    (override ?? process.env.V2_EXPLAIN_MODEL ?? 'haiku').trim() || 'haiku';
  return getConvoModel(raw);
}

/** Free-chat default for chat / correct / hint / translate (dialogue-6 A/B pick). */
export const DEFAULT_CHAT_QWEN = 'Qwen/Qwen3-235B-A22B-Instruct-2507';

/** Teaching-request turns — never falls back to the chat model. */
export const DEFAULT_CHAT_TEACH_QWEN = 'Qwen/Qwen3.8-Max';

/** Free-talk acceptance reviewer (tests) — default Claude Sonnet; override via env. */
export const DEFAULT_CHAT_REVIEW_MODEL = 'anthropic:claude-sonnet-5-5';
/** @deprecated Use DEFAULT_CHAT_REVIEW_MODEL */
export const DEFAULT_CHAT_REVIEW_QWEN = DEFAULT_CHAT_REVIEW_MODEL;

/**
 * Free-chat v6 model specs. Default Qwen on DeepInfra (instruct / non-thinking).
 * Never defaults to Qwen2.5-7B. Claude still possible via env (`haiku` / `anthropic:…`).
 */
export function parseV2ChatModelSpec(
  raw?: string | null,
  envFallback: string | null | undefined = process.env.V2_CHAT_MODEL,
): ConvoModelSpec {
  const s = (raw ?? envFallback ?? '').trim();
  if (!s) {
    return {
      provider: 'deepinfra',
      modelId: DEFAULT_CHAT_QWEN,
      label: 'qwen',
    };
  }
  // Reject accidental 7B defaults even if set in env shorthand.
  if (/qwen2\.5-7b/i.test(s)) {
    return {
      provider: 'deepinfra',
      modelId: DEFAULT_CHAT_QWEN,
      label: 'qwen',
    };
  }
  return parseConvoModelSpec(s);
}

function languageModelFromSpec(spec: ConvoModelSpec): LanguageModel {
  if (spec.provider === 'anthropic') {
    const anthropic = createAnthropic({
      apiKey: process.env.ANTHROPIC_API_KEY ?? '',
    });
    return anthropic(spec.modelId) as LanguageModel;
  }
  return deepinfra(spec.modelId);
}

/** Chat turn model — `V2_CHAT_MODEL`, default Qwen DeepInfra. */
export function getV2ChatModel(override?: string | null): LanguageModel {
  return languageModelFromSpec(
    parseV2ChatModelSpec(override, process.env.V2_CHAT_MODEL),
  );
}

/** Correction grader — `V2_CHAT_CORRECT_MODEL`. */
export function getV2ChatCorrectModel(override?: string | null): LanguageModel {
  return languageModelFromSpec(
    parseV2ChatModelSpec(override, process.env.V2_CHAT_CORRECT_MODEL),
  );
}

/** Hint («ساعدني أرد») — `V2_CHAT_HINT_MODEL`. */
export function getV2ChatHintModel(override?: string | null): LanguageModel {
  return languageModelFromSpec(
    parseV2ChatModelSpec(override, process.env.V2_CHAT_HINT_MODEL),
  );
}

/** Translate-on-tap — `V2_CHAT_TRANSLATE_MODEL`. */
export function getV2ChatTranslateModel(
  override?: string | null,
): LanguageModel {
  return languageModelFromSpec(
    parseV2ChatModelSpec(override, process.env.V2_CHAT_TRANSLATE_MODEL),
  );
}

/**
 * Teaching-request turns — `V2_CHAT_TEACH_MODEL`.
 * Defaults to DEFAULT_CHAT_TEACH_QWEN when unset. Never falls back to the chat model.
 */
export function parseV2ChatTeachModelSpec(
  raw?: string | null,
): ConvoModelSpec {
  const teach = (raw ?? process.env.V2_CHAT_TEACH_MODEL ?? '').trim();
  if (teach) return parseV2ChatModelSpec(teach, null);
  return parseV2ChatModelSpec(DEFAULT_CHAT_TEACH_QWEN, null);
}

export function getV2ChatTeachModel(override?: string | null): LanguageModel {
  return languageModelFromSpec(parseV2ChatTeachModelSpec(override));
}

export function parseV2ChatCorrectModelSpec(
  raw?: string | null,
): ConvoModelSpec {
  return parseV2ChatModelSpec(raw, process.env.V2_CHAT_CORRECT_MODEL);
}

export function parseV2ChatHintModelSpec(raw?: string | null): ConvoModelSpec {
  return parseV2ChatModelSpec(raw, process.env.V2_CHAT_HINT_MODEL);
}

export function parseV2ChatTranslateModelSpec(
  raw?: string | null,
): ConvoModelSpec {
  return parseV2ChatModelSpec(raw, process.env.V2_CHAT_TRANSLATE_MODEL);
}

/**
 * Acceptance reviewer — `V2_CHAT_REVIEW_MODEL`.
 * Defaults to Claude Sonnet for free-talk tests.
 */
export function parseV2ChatReviewModelSpec(
  raw?: string | null,
): ConvoModelSpec {
  const review = (raw ?? process.env.V2_CHAT_REVIEW_MODEL ?? '').trim();
  if (review) return parseV2ChatModelSpec(review, null);
  return parseV2ChatModelSpec(DEFAULT_CHAT_REVIEW_MODEL, null);
}

export function getV2ChatReviewModel(override?: string | null): LanguageModel {
  return languageModelFromSpec(parseV2ChatReviewModelSpec(override));
}
