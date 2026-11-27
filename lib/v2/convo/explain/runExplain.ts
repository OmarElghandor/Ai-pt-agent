import type { ExplainKind } from '@/lib/v2/convo/sideChannel/explainRequest';
import {
  getCachedExplain,
  setCachedExplain,
} from './cache';
import { liveExplainCaller, stubExplainCaller } from './call';
import {
  fallbackExplainCard,
  validateExplainRaw,
} from './validate';
import type {
  ExplainCaller,
  ExplainCardData,
} from './types';

export type RunExplainInput = {
  question: string;
  kind: ExplainKind;
  level?: number;
  last3?: string[];
  grounding?: string;
  language?: string;
  caller?: ExplainCaller;
};

export type RunExplainResult = {
  card: ExplainCardData;
  modelCalls: number;
  wroteLearnerError: false;
};

/**
 * Explain call + cache + validate. Never writes learner progress/errors.
 */
export async function runExplain(
  input: RunExplainInput,
): Promise<RunExplainResult> {
  const language = input.language ?? 'pt-PT';
  const cached = getCachedExplain(language, input.question);
  if (cached) {
    return { card: cached, modelCalls: 0, wroteLearnerError: false };
  }

  const caller =
    input.caller ??
    (process.env.V2_EXPLAIN_STUB === '1'
      ? stubExplainCaller()
      : liveExplainCaller);

  let modelCalls = 0;
  let raw = await caller({
    question: input.question,
    kind: input.kind,
    level: input.level ?? 1,
    last3: input.last3 ?? [],
    grounding: input.grounding ?? '',
  });
  modelCalls += 1;

  let validated = validateExplainRaw(raw, input.kind);
  if (!validated.ok) {
    raw = await caller({
      question: input.question,
      kind: input.kind,
      level: input.level ?? 1,
      last3: input.last3 ?? [],
      grounding: input.grounding ?? '',
      retryNote: validated.reason,
    });
    modelCalls += 1;
    validated = validateExplainRaw(raw, input.kind);
  }

  const card = validated.ok
    ? validated.card
    : fallbackExplainCard(input.kind, input.question);

  setCachedExplain(language, input.question, card);
  return { card, modelCalls, wroteLearnerError: false };
}

export function recordExplainedId(
  explained: string[],
  id: string,
  max = 10,
): string[] {
  const next = [id, ...explained.filter((x) => x !== id)];
  return next.slice(0, max);
}
