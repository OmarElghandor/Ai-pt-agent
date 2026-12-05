import { streamText } from 'ai';
import {
  ANTHROPIC_NO_THINKING,
  DEFAULT_CHAT_TEACH_QWEN,
  getV2ChatModel,
  getV2ChatTeachModel,
  parseV2ChatModelSpec,
  parseV2ChatTeachModelSpec,
} from '@/lib/model';
import { estimateUsd } from '@/lib/v2/generation/lesson/prices';
import { applyChatOutputFixes } from './outputFixes';
import { stripPtTransliteration } from './parsePtSpans';
import {
  CHAT_HISTORY_LIMIT,
  TEACH_HISTORY_LIMIT,
  messagesForModel,
} from './historyWindow';
import {
  buildChatTrailerMessage,
  loadNourChatPrompt,
  loadNourExplainPrompt,
  loadNourTeachPrompt,
} from './promptFiles';
import { genderFromLearnerLine } from './genderAddress';
import {
  isExplanationTurn,
  isTeachTurn,
  priorTurnWasExplanation,
} from './teachRequest';
import type { ChatMessage, ChatTurnMetrics } from './types';
import { extractUsageTokenCounts } from './usageTokens';

export {
  CHAT_HISTORY_LIMIT,
  TEACH_HISTORY_LIMIT,
  messagesForModel,
} from './historyWindow';

/** Abort a stream attempt if no first token arrives within this window. */
export const STREAM_TTFT_TIMEOUT_MS = 4000;

export type StreamChatTurnInput = {
  system: string;
  learnerLine: string;
  messages: ChatMessage[];
  /** Latest learner text — used for teach-request routing. */
  learnerText?: string;
  /** Session id for DeepInfra prompt_cache_key. */
  sessionId?: string | null;
  /** Non-prod / acceptance overrides (DeepInfra or Anthropic model ids). */
  chatModelOverride?: string | null;
  teachModelOverride?: string | null;
  /**
   * Force teach SKU + history window. Used for code-owned lesson turns
   * (structure comes from `trailerOverride`, not sticky `<task>`).
   */
  forceTeach?: boolean;
  /**
   * Force free-chat SKU even when the learner text looks like Arabic teach
   * (paused lesson / quit free chat).
   */
  forceChat?: boolean;
  /**
   * Keep explain/teach prompts and history window, but run on V2_CHAT_MODEL
   * (teach daily cap hit).
   */
  preferChatSku?: boolean;
  /**
   * Free-talk §0 / §3.2b: route by isExplanationTurn (mostly-Arabic + PT howto).
   * Uses explain prompt; never lesson teach style.
   */
  freeTalkExplainRouting?: boolean;
  /**
   * Prior explain target kept on the session — appended as one context line
   * on explain turns so follow-ups stay on-topic.
   */
  lastExplained?: { item: string; learner_wanted: string } | null;
  /** Replace the default teach/chat trailer with a lesson instruction. */
  trailerOverride?: string | null;
  onDelta?: (chunk: string) => void;
};

export type StreamChatTurnResult = {
  text: string;
  metrics: ChatTurnMetrics;
};

function genderReminderLine(learnerLine: string): string {
  const gender = genderFromLearnerLine(learnerLine);
  if (gender === 'female') {
    return 'Address the learner as a woman: إنتي / قولي / عايزة. Never إنت / قول / عايز.';
  }
  return 'Address the learner as a man: إنت / قول / عايز. Never إنتي / قولي / عايزة.';
}

function withGenderLast(body: string, learnerLine: string): string {
  const trimmed = body.trim();
  const gender = genderReminderLine(learnerLine);
  // Drop a mid-body gender paragraph if the markdown still has one.
  const withoutDup = trimmed
    .split(/\n+/)
    .filter(
      (line) =>
        !/Address the learner as a (man|woman):/i.test(line) &&
        !/Never إنتي|Never إنت /.test(line),
    )
    .join('\n')
    .trim();
  return `${withoutDup}\n\n${gender}`;
}

/** Drop the trailing user turn when it is the message being routed now. */
function dropTrailingCurrentUser(
  messages: ChatMessage[],
  learnerText: string,
): ChatMessage[] {
  if (!learnerText.trim() || messages.length === 0) return messages;
  let lastUserIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]!.role === 'user') {
      lastUserIdx = i;
      break;
    }
  }
  if (lastUserIdx < 0) return messages;
  if (messages[lastUserIdx]!.text !== learnerText) return messages;
  return messages.slice(0, lastUserIdx).concat(messages.slice(lastUserIdx + 1));
}

type AttemptResult = {
  text: string;
  ttftMs: number;
  totalMs: number;
  counts: ReturnType<typeof extractUsageTokenCounts>;
  usd: number | null;
  abortedBeforeToken: boolean;
};

async function streamOnce(
  opts: {
    model: ReturnType<typeof getV2ChatModel>;
    system: string;
    history: { role: 'user' | 'assistant'; content: string }[];
    spec: ReturnType<typeof parseV2ChatModelSpec>;
    sessionId?: string | null;
    onDelta?: (chunk: string) => void;
    /** When false, suppress onDelta (used for abandoned timed-out attempt). */
    emitDeltas: boolean;
  },
): Promise<AttemptResult> {
  const started = Date.now();
  let ttftMs = -1;
  let text = '';
  let abortedBeforeToken = false;

  const deepInfraOpts =
    opts.spec.provider === 'deepinfra' && opts.sessionId
      ? {
          deepinfra: {
            prompt_cache_key: `v2-chat-${opts.sessionId}`,
          },
        }
      : {};

  const abort = new AbortController();
  const ttftTimer = setTimeout(() => {
    if (ttftMs < 0) {
      abortedBeforeToken = true;
      abort.abort();
    }
  }, STREAM_TTFT_TIMEOUT_MS);

  try {
    const streamArgs = {
      model: opts.model,
      system: opts.system,
      messages: opts.history,
      maxOutputTokens: 220,
      abortSignal: abort.signal,
      ...(opts.spec.provider === 'anthropic'
        ? { providerOptions: ANTHROPIC_NO_THINKING }
        : {
            temperature: 0.6 as const,
            ...(Object.keys(deepInfraOpts).length
              ? { providerOptions: deepInfraOpts }
              : {}),
          }),
    };
    // Cast: AI SDK unions providerOptions narrowly across providers.
    const result = streamText(streamArgs as Parameters<typeof streamText>[0]);

    for await (const chunk of result.textStream) {
      if (ttftMs < 0) {
        ttftMs = Date.now() - started;
        clearTimeout(ttftTimer);
      }
      text += chunk;
      if (opts.emitDeltas) opts.onDelta?.(chunk);
    }
    if (!text.trim() && !abortedBeforeToken) {
      const full = await result.text;
      if (full?.trim()) {
        text = full;
        if (ttftMs < 0) ttftMs = Date.now() - started;
        if (opts.emitDeltas) opts.onDelta?.(full);
      }
    }

    const usage = await Promise.resolve(result.usage).then(
      (u) => u,
      () => undefined,
    );
    const totalMs = Date.now() - started;
    const counts = extractUsageTokenCounts(usage);
    const usd = estimateUsd(opts.spec.provider, opts.spec.modelId, {
      input_tokens:
        counts.uncachedInputTokens ?? counts.inputTokens ?? undefined,
      output_tokens: counts.outputTokens ?? undefined,
      cache_read_input_tokens: counts.cachedInputTokens ?? undefined,
    });

    if (ttftMs < 0) ttftMs = Date.now() - started;

    return {
      text,
      ttftMs,
      totalMs,
      counts,
      usd,
      abortedBeforeToken: abortedBeforeToken && !text.trim(),
    };
  } catch (err) {
    const aborted =
      abortedBeforeToken ||
      (err instanceof Error &&
        (err.name === 'AbortError' || /abort/i.test(err.message)));
    const totalMs = Date.now() - started;
    return {
      text: '',
      ttftMs: ttftMs < 0 ? totalMs : ttftMs,
      totalMs,
      counts: extractUsageTokenCounts(undefined),
      usd: 0,
      abortedBeforeToken: aborted && !text.trim(),
    };
  } finally {
    clearTimeout(ttftTimer);
  }
}

/**
 * One streamed free-chat turn.
 * System = nour.system.md + learner line (stable for prompt cache).
 * Teach/chat addenda are ephemeral trailing user messages (not saved).
 * Aborts if no first token within STREAM_TTFT_TIMEOUT_MS and retries once.
 */
export async function streamChatTurn(
  input: StreamChatTurnInput,
): Promise<StreamChatTurnResult> {
  const learnerText =
    input.learnerText ??
    [...input.messages].reverse().find((m) => m.role === 'user')?.text ??
    '';
  const forceTeach = Boolean(input.forceTeach);
  const forceChat = Boolean(input.forceChat);
  const freeRouting = Boolean(input.freeTalkExplainRouting);
  /** History may already include the current user turn — exclude it for sticky. */
  const priorExplanation = priorTurnWasExplanation(
    dropTrailingCurrentUser(input.messages, learnerText),
  );
  // Lesson turns (forceTeach + trailer): V2_CHAT_MODEL (235B).
  // Max only for free-talk explanations (and the live planner, elsewhere).
  const lessonTurn = Boolean(input.forceTeach && input.trailerOverride?.trim());
  /** Free talk §3.2b: mostly-Arabic (or PT howto) → explain. forceTeach without lesson trailer = empty-filter re-run. */
  const explanation =
    !forceChat &&
    freeRouting &&
    ((forceTeach && !lessonTurn) ||
      (!forceTeach &&
        isExplanationTurn(learnerText, { priorExplanation })));
  const teach =
    !forceChat &&
    (forceTeach ||
      explanation ||
      (!freeRouting &&
        isTeachTurn({
          learnerText,
          allowSticky: false,
        })));
  const teachCapHit = Boolean(input.preferChatSku && teach && !lessonTurn);
  const useTeachSku = Boolean(teach && !lessonTurn && !teachCapHit);
  const spec = useTeachSku
    ? parseV2ChatTeachModelSpec(input.teachModelOverride)
    : parseV2ChatModelSpec(
        lessonTurn
          ? input.teachModelOverride || input.chatModelOverride
          : input.chatModelOverride,
        process.env.V2_CHAT_MODEL,
      );
  const model = useTeachSku
    ? getV2ChatTeachModel(input.teachModelOverride)
    : getV2ChatModel(
        lessonTurn
          ? input.teachModelOverride || input.chatModelOverride
          : input.chatModelOverride,
      );
  if (teachCapHit) {
    console.info(
      JSON.stringify({
        tag: 'v2_chat_teach_cap_hit',
        session_id: input.sessionId ?? null,
      }),
    );
  }
  const system = lessonTurn
    ? `${input.system}\n\n${input.learnerLine}\n\n${loadNourTeachPrompt().trim()}`
    : `${input.system}\n\n${input.learnerLine}`;
  const historyLimit = teach ? TEACH_HISTORY_LIMIT : CHAT_HISTORY_LIMIT;
  const history = messagesForModel(input.messages, historyLimit);
  if (input.trailerOverride?.trim()) {
    history.push({ role: 'user', content: input.trailerOverride.trim() });
  } else if (teach && (explanation || freeRouting)) {
    const last = input.lastExplained;
    const lastLine =
      last?.item?.trim() && last?.learner_wanted?.trim()
        ? `Last explained: ${last.item.trim()}. Learner wanted: ${last.learner_wanted.trim()}. If this message is a follow-up (أمثلة، نفس المعنى؟، طب ودي؟، مثال تاني), answer about that.`
        : last?.item?.trim()
          ? `Last explained: ${last.item.trim()}. If this message is a follow-up (أمثلة، نفس المعنى؟، طب ودي؟، مثال تاني), answer about that.`
          : '';
    // Taxi drop-off: prefer parar / deixar-me — never «Queria sair aqui».
    const taxiHint =
      /تاكسي|سواق/u.test(learnerText) && /انزل|أنزل|نزل/u.test(learnerText)
        ? 'Taxi drop-off how-to: use «Pode parar aqui, por favor.» or «Pode deixar-me aqui, por favor.» — never «Queria sair aqui». sair = leave a place; parar = stop; deixar-me = drop someone off.'
        : '';
    const yesNoHint = /نفس\s*المعنى|نفس\s*المعني/u.test(learnerText)
      ? 'Yes/no meaning check: first line MUST start with أيوه or لأ or مش بالظبط + a short why, then the better sentence if needed. Do not rebuild the same phrase without answering.'
      : '';
    history.push({
      role: 'user',
      content: withGenderLast(
        [
          'Follow these explanation style rules for your reply (app block, not the learner):',
          loadNourExplainPrompt().trim(),
          'Do not write a <task> tag. Do not give a quiz or «جرّب تقول».',
          ...(lastLine ? [lastLine] : []),
          ...(taxiHint ? [taxiHint] : []),
          ...(yesNoHint ? [yesNoHint] : []),
        ].join('\n\n'),
        input.learnerLine,
      ),
    });
  } else if (teach) {
    // Custom-lesson style trailer when somehow teach without lesson trailer.
    history.push({
      role: 'user',
      content: withGenderLast(
        [
          'Follow these teaching style rules for your reply (app block, not the learner):',
          loadNourTeachPrompt().trim(),
          'Do not write a <task> tag. Structure is owned by the app when a lesson is active.',
        ].join('\n\n'),
        input.learnerLine,
      ),
    });
  } else {
    history.push({
      role: 'user',
      content: withGenderLast(
        buildChatTrailerMessage(loadNourChatPrompt()),
        input.learnerLine,
      ),
    });
  }

  const started = Date.now();
  let attempt = await streamOnce({
    model,
    system,
    history,
    spec,
    sessionId: input.sessionId,
    onDelta: input.onDelta,
    emitDeltas: true,
  });

  let usdSum = attempt.usd ?? 0;
  /** First attempt that produced a token — prefer its TTFT. */
  let successTtft = !attempt.abortedBeforeToken && attempt.text.trim()
    ? attempt.ttftMs
    : -1;

  if (attempt.abortedBeforeToken || !attempt.text.trim()) {
    // Brief pause so the aborted provider call can release before retry.
    await new Promise((r) => setTimeout(r, 250));
    const retry = await streamOnce({
      model,
      system,
      history,
      spec,
      sessionId: input.sessionId,
      onDelta: input.onDelta,
      emitDeltas: true,
    });
    usdSum += retry.usd ?? 0;
    attempt = retry;
    if (successTtft < 0 && !retry.abortedBeforeToken && retry.text.trim()) {
      successTtft = retry.ttftMs;
    } else if (successTtft < 0) {
      successTtft = retry.ttftMs;
    }
  }

  const totalMs = Date.now() - started;
  const ttftMs = successTtft < 0 ? totalMs : successTtft;

  console.info(
    JSON.stringify({
      tag: 'v2_chat_turn_cost',
      model: spec.modelId,
      label: spec.label,
      provider: spec.provider,
      teach,
      ttft_ms: ttftMs,
      total_ms: totalMs,
      input_tokens: attempt.counts.inputTokens,
      cached_input_tokens: attempt.counts.cachedInputTokens,
      uncached_input_tokens: attempt.counts.uncachedInputTokens,
      output_tokens: attempt.counts.outputTokens,
      usd_estimate: usdSum,
    }),
  );

  // Free-talk teach/explain turns expect Max. Lesson reactions run on 235B.
  const expectedTeachModel = parseV2ChatModelSpec(
    process.env.V2_CHAT_TEACH_MODEL || DEFAULT_CHAT_TEACH_QWEN,
    null,
  ).modelId;
  const teachModelMismatch =
    useTeachSku && spec.modelId !== expectedTeachModel;

  return {
    text: applyChatOutputFixes(stripPtTransliteration(attempt.text)),
    metrics: {
      ttft_ms: ttftMs,
      total_ms: totalMs,
      input_tokens: attempt.counts.inputTokens,
      cached_input_tokens: attempt.counts.cachedInputTokens,
      uncached_input_tokens: attempt.counts.uncachedInputTokens,
      output_tokens: attempt.counts.outputTokens,
      model: spec.modelId,
      usd_estimate: usdSum,
      teach: useTeachSku,
      explanation: Boolean(explanation && !lessonTurn),
      teach_cap_hit: teachCapHit || undefined,
      ...(useTeachSku || teachCapHit
        ? {
            expected_teach_model: expectedTeachModel,
            teach_model_mismatch: teachModelMismatch,
          }
        : {}),
    },
  };
}
