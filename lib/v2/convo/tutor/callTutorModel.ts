import { estimateConvoPromptTokens } from '@/lib/v2/convo/prompt';
import { emitVisibleStreamDelta } from '@/lib/v2/convo/output/parseOpen';
import type {
  ConvoStreamModel,
  ConvoTurnMetrics,
  ConvoTurnStreamEvent,
} from '@/lib/v2/convo/turn/types';
import {
  parseTutorSegments,
  visibleTutorStreamText,
  type ParseTutorSegmentsResult,
} from './parseSegments';
import type { TutorSegment } from './types';

export type CallTutorModelResult = {
  segments: TutorSegment[];
  pt: string;
  eg: string;
  ar: string;
  reported_goal_ids: string[];
  unknownWords: string[];
  metricsPartial: Pick<
    ConvoTurnMetrics,
    'ttft_ms' | 'input_tokens' | 'cached_input_tokens' | 'output_tokens'
  >;
  usedAskFallback?: boolean;
};

/**
 * Stream the tutor model; parse EG:/PT: segments. One regenerate on soft fail.
 */
export async function callTutorModel(opts: {
  model: ConvoStreamModel;
  system: string;
  prompt: string;
  emit: (event: ConvoTurnStreamEvent) => void;
  allowFormal?: boolean;
  fallbackAsk?: { tl: string; ar: string } | null;
  /** Learner text for echo check (3+ word exact copy). */
  learnerAnswer?: string;
  /** reaction (default) vs free talk. */
  parseMode?: 'reaction' | 'talk';
}): Promise<CallTutorModelResult> {
  const { model, system, prompt, emit } = opts;
  const maxTokens = 220;

  let rawAcc = '';
  let visibleAcc = '';
  const onChunk = (chunk: string) => {
    rawAcc += chunk;
    const nextVisible = visibleTutorStreamText(rawAcc);
    visibleAcc = emitVisibleStreamDelta({
      nextVisible,
      visibleAcc,
      emit,
    });
  };

  const streamFn = model.stream?.bind(model) ?? model.complete.bind(model);
  let result = await streamFn({
    system,
    prompt,
    maxTokens,
    onChunk,
  });

  const parseOpts = {
    allowFormal: opts.allowFormal,
    learnerAnswer: opts.learnerAnswer,
    mode: opts.parseMode ?? ('reaction' as const),
  };
  let parsed: ParseTutorSegmentsResult = parseTutorSegments(
    result.text,
    parseOpts,
  );

  if (parsed.decision === 'regenerate' && parsed.regenerateReason) {
    emit({ type: 'reaction_reset', text: '' });
    rawAcc = '';
    visibleAcc = '';
    result = await streamFn({
      system,
      prompt,
      maxTokens,
      regenerateReason: parsed.regenerateReason,
      onChunk,
    });
    parsed = parseTutorSegments(result.text, parseOpts);
    if (parsed.decision === 'regenerate') {
      emit({ type: 'reaction_reset', text: '' });
      const ask = opts.fallbackAsk;
      if (ask?.tl) {
        const pt = `Hmm… ${ask.tl}`.trim();
        const segments: TutorSegment[] = [{ type: 'tl', text: pt }];
        emit({ type: 'reaction_reset', text: pt });
        const inputTokens =
          result.usage?.inputTokens ??
          estimateConvoPromptTokens(`${system}\n${prompt}`);
        const cachedInputTokens =
          typeof result.usage?.cachedInputTokens === 'number'
            ? result.usage.cachedInputTokens
            : null;
        const outputTokens =
          result.usage?.outputTokens ??
          estimateConvoPromptTokens(result.text);
        return {
          segments,
          pt,
          eg: '',
          ar: ask.ar || '',
          reported_goal_ids: [],
          unknownWords: [],
          usedAskFallback: true,
          metricsPartial: {
            ttft_ms: result.ttftMs,
            input_tokens: inputTokens,
            cached_input_tokens: cachedInputTokens,
            output_tokens: outputTokens,
          },
        };
      }
      parsed = {
        ...parsed,
        segments: [],
        pt: '',
        eg: '',
        ar: '',
        decision: 'drop',
      };
    }
  }

  const inputTokens =
    result.usage?.inputTokens ??
    estimateConvoPromptTokens(`${system}\n${prompt}`);
  const cachedInputTokens =
    typeof result.usage?.cachedInputTokens === 'number'
      ? result.usage.cachedInputTokens
      : null;
  const outputTokens =
    result.usage?.outputTokens ?? estimateConvoPromptTokens(result.text);

  const dropped = parsed.decision === 'drop';
  return {
    segments: dropped ? [] : parsed.segments,
    pt: dropped ? '' : parsed.pt,
    eg: dropped ? '' : parsed.eg,
    ar: dropped ? '' : parsed.ar,
    reported_goal_ids: dropped ? [] : parsed.reported_goal_ids,
    unknownWords: [],
    metricsPartial: {
      ttft_ms: result.ttftMs,
      input_tokens: inputTokens,
      cached_input_tokens: cachedInputTokens,
      output_tokens: outputTokens,
    },
  };
}
