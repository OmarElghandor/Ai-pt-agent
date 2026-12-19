import { generateText } from 'ai';
import { getV2ChatModel } from '@/lib/model';
import { filterSessionReply } from './filters';
import { sessionChatModelId } from './env';
import type { NourNotebook } from './notebook';
import type { LearnerFact } from './types';

export type OpeningCall = (opts: {
  prompt: string;
  modelId: string;
}) => Promise<string>;

export function buildFollowUpPrompt(opts: {
  notebook: NourNotebook;
  learnerLine: string;
}): string {
  const facts = opts.notebook.learner_facts.slice(0, 2);
  return [
    'Write the opening of a follow-up Portuguese lesson conversation.',
    'Return JSON only: {"opening":"...","facts_used":["..."]}.',
    'opening: 2 short pt-PT lines wrapped in <pt> tags, tu form, plus at most one Egyptian line.',
    'Use where_we_stopped and at most 2 facts. facts_used must be copied exactly from the fact list.',
    'Do not mention any fact that is not in the list.',
    opts.learnerLine,
    `where_we_stopped: ${opts.notebook.where_we_stopped}`,
    'facts:',
    facts.length ? facts.map((fact) => `- ${fact.text}`).join('\n') : '- (none)',
  ].join('\n');
}

function factMatches(used: string, notebookFacts: LearnerFact[]): boolean {
  const needle = used.trim().toLowerCase();
  if (!needle) return false;
  return notebookFacts.some((fact) => {
    const hay = fact.text.trim().toLowerCase();
    return hay === needle || hay.includes(needle) || needle.includes(hay);
  });
}

export function parseFollowUpOpening(raw: string): {
  opening: string;
  facts_used: string[];
} | null {
  const trimmed = raw.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try {
    const parsed = JSON.parse(trimmed) as {
      opening?: unknown;
      facts_used?: unknown;
    };
    if (typeof parsed.opening !== 'string' || !parsed.opening.trim()) return null;
    const facts = Array.isArray(parsed.facts_used)
      ? parsed.facts_used.filter((item): item is string => typeof item === 'string')
      : [];
    return { opening: parsed.opening.trim(), facts_used: facts };
  } catch {
    if (!trimmed) return null;
    return { opening: trimmed, facts_used: [] };
  }
}

export function followUpOpeningAllowed(
  opening: string,
  factsUsed: string[],
  notebookFacts: LearnerFact[],
): boolean {
  if (factsUsed.length > 2) return false;
  if (factsUsed.some((fact) => !factMatches(fact, notebookFacts))) return false;
  if (notebookFacts.length > 0 && factsUsed.length === 0) {
    const mentioned = notebookFacts.some((fact) =>
      fact.text
        .split(/[^\p{L}\p{N}]+/u)
        .filter((token) => token.length >= 4)
        .some((token) => opening.toLowerCase().includes(token.toLowerCase())),
    );
    if (!mentioned) return false;
  }
  const filtered = filterSessionReply(opening, true);
  if (!filtered.text.trim()) return false;
  if (filtered.drops.some((drop) => drop.reason.startsWith('brazilian:'))) {
    return false;
  }
  return true;
}

async function defaultOpeningCall(opts: {
  prompt: string;
  modelId: string;
}): Promise<string> {
  const result = await generateText({
    model: getV2ChatModel(opts.modelId),
    prompt: opts.prompt,
    maxOutputTokens: 280,
    temperature: 0.4,
  });
  return result.text ?? '';
}

export async function buildFollowUpOpening(opts: {
  notebook: NourNotebook;
  learnerLine: string;
  call?: OpeningCall;
  modelId?: string | null;
}): Promise<string | null> {
  const call = opts.call ?? defaultOpeningCall;
  const modelId = sessionChatModelId(opts.modelId);
  const prompt = buildFollowUpPrompt({
    notebook: opts.notebook,
    learnerLine: opts.learnerLine,
  });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const raw = await call({ prompt, modelId });
    const parsed = parseFollowUpOpening(raw);
    if (!parsed) continue;
    if (
      !followUpOpeningAllowed(
        parsed.opening,
        parsed.facts_used,
        opts.notebook.learner_facts,
      )
    ) {
      continue;
    }
    const filtered = filterSessionReply(parsed.opening, true);
    return filtered.text;
  }
  return null;
}
