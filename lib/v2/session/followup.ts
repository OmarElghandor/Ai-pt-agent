import { generateText } from 'ai';
import { getV2ChatModel } from '@/lib/model';
import { parsePtReply } from '@/lib/v2/chat/parsePtSpans';
import { filterSessionReply } from './filters';
import { sessionChatModelId } from './env';
import type { NourNotebook } from './notebook';
import { loadTopicMap, normalizeTopicTl } from './topicMap';
import type { AddressForm, LearnerFact, OpeningCheck } from './types';

export type OpeningCall = (opts: {
  prompt: string;
  modelId: string;
}) => Promise<string>;

export function buildFollowUpPrompt(opts: {
  notebook: NourNotebook;
  learnerLine: string;
}): string {
  const facts = opts.notebook.learner_facts.slice(0, 1);
  return [
    'Write the opening of a follow-up Portuguese lesson conversation.',
    'Return JSON only: {"opening":"...","facts_used":["..."]}.',
    'opening: exactly 2 pt-PT lines wrapped in <pt> tags, tu form, plus exactly one Egyptian line.',
    'Use where_we_stopped and exactly 1 life fact when a fact exists. facts_used must be copied exactly from the fact list.',
    'Never quote a sentence the learner said.',
    'Do not mention any fact that is not in the list.',
    opts.learnerLine,
    `where_we_stopped: ${opts.notebook.where_we_stopped}`,
    'facts:',
    facts.length ? facts.map((fact) => `- ${fact.text}`).join('\n') : '- (none)',
  ].join('\n');
}

function quotesLearnerSentence(opening: string, sentences: string[]): boolean {
  const hay = opening.toLowerCase();
  return sentences.some((sentence) => {
    const needle = sentence.trim().toLowerCase();
    return needle.length >= 8 && hay.includes(needle);
  });
}

const FACT_ALIASES: Record<string, string[]> = {
  alexandria: ['alexandria', 'اسكندريه', 'إسكندرية', 'اسكندرية'],
  gym: ['gym', 'ginasio', 'ginásio', 'جيم', 'الجيم'],
  rain: ['rain', 'chuva', 'مطر', 'المطر'],
  lisbon: ['lisbon', 'lisboa'],
  summer: ['summer', 'verao', 'verão', 'صيف'],
};

function factKeyTerms(text: string): string[] {
  const folded = normalizeTopicTl(text);
  const tokens = `${text} ${folded}`
    .split(/[^\p{L}\p{N}]+/u)
    .map((token) => token.trim())
    .filter((token) => token.length >= 3);
  const extra: string[] = [];
  for (const aliases of Object.values(FACT_ALIASES)) {
    if (aliases.some((alias) => text.toLowerCase().includes(alias) || folded.includes(normalizeTopicTl(alias)))) {
      extra.push(...aliases);
    }
  }
  return [...new Set([...tokens, ...extra].map((token) => token.toLowerCase()))];
}

function factMatches(used: string, notebookFacts: LearnerFact[]): boolean {
  const needle = used.trim().toLowerCase();
  if (!needle) return false;
  return notebookFacts.some((fact) => {
    const hay = fact.text.trim().toLowerCase();
    if (hay === needle || hay.includes(needle) || needle.includes(hay)) return true;
    const keys = factKeyTerms(fact.text);
    return keys.some((key) => key.length >= 3 && needle.includes(key));
  });
}

function openingMentionsFact(opening: string, notebookFacts: LearnerFact[]): boolean {
  const hay = `${opening} ${normalizeTopicTl(opening)}`.toLowerCase();
  return notebookFacts.some((fact) =>
    factKeyTerms(fact.text).some((key) => key.length >= 3 && hay.includes(key)),
  );
}

export function lastLayerTitleEg(
  topic: string,
  lastLayerId?: string | null,
): string {
  const map = loadTopicMap(topic);
  const hit = map.layers.find((layer) => layer.id === lastLayerId);
  return (hit ?? map.layers[0])?.title_eg ?? map.title_eg;
}

export function followUpTemplate(opts: {
  name: string;
  topicTl: string;
  lastLayerTitleEg: string;
  address: AddressForm;
}): string {
  const eg =
    opts.address === 'female'
      ? `أهلاً بيكي تاني! المرة اللي فاتت وقفنا عند ${opts.lastLayerTitleEg}، يلا نكمّل من هنا.`
      : `أهلاً بيك تاني! المرة اللي فاتت وقفنا عند ${opts.lastLayerTitleEg}، يلا نكمّل من هنا.`;
  return [
    `<pt>Olá de novo, ${opts.name}!</pt>`,
    `<pt>Da última vez falámos sobre ${opts.topicTl}.</pt>`,
    eg,
  ].join('\n');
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

export function followUpOpeningChecks(
  opening: string,
  factsUsed: string[],
  notebookFacts: LearnerFact[],
  learnerSentences: string[] = [],
): OpeningCheck[] {
  const parsed = parsePtReply(opening);
  const pt = parsed.filter((line) => line.kind === 'pt');
  const eg = parsed.filter((line) => line.kind === 'eg' || line.kind === 'mix');
  const quoted = quotesLearnerSentence(opening, learnerSentences);
  const factsOk = !factsUsed.some((fact) => !factMatches(fact, notebookFacts));
  let mentioned = true;
  if (notebookFacts.length > 0 && factsUsed.length === 0) {
    mentioned = openingMentionsFact(opening, notebookFacts);
  }
  const filtered = filterSessionReply(opening, true);
  const brazilian = filtered.drops.some((drop) => drop.reason.startsWith('brazilian:'));
  return [
    {
      name: 'at most one fact',
      ok: factsUsed.length <= 1,
      reason: factsUsed.length <= 1 ? 'ok' : `facts_used has ${factsUsed.length}`,
    },
    {
      name: '2 pt + 1 eg',
      ok: pt.length === 2 && eg.length === 1,
      reason:
        pt.length === 2 && eg.length === 1
          ? 'ok'
          : `pt ${pt.length}, eg ${eg.length}`,
    },
    {
      name: 'no learner quote',
      ok: !quoted,
      reason: quoted ? 'opening quotes a learner sentence' : 'ok',
    },
    {
      name: 'facts match notebook',
      ok: factsOk && mentioned,
      reason: !factsOk
        ? 'facts_used is not in the notebook'
        : mentioned
          ? 'ok'
          : 'opening does not mention a notebook fact',
    },
    {
      name: 'filtered opening',
      ok: Boolean(filtered.text.trim()) && !brazilian,
      reason: !filtered.text.trim()
        ? 'filter emptied the opening'
        : brazilian
          ? 'brazilian form'
          : 'ok',
    },
  ];
}

export function followUpOpeningAllowed(
  opening: string,
  factsUsed: string[],
  notebookFacts: LearnerFact[],
  learnerSentences: string[] = [],
): boolean {
  return followUpOpeningChecks(
    opening,
    factsUsed,
    notebookFacts,
    learnerSentences,
  ).every((check) => check.ok);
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

export type FollowUpBuild = {
  opening: string | null;
  raw: string;
  checks: OpeningCheck[];
};

export async function buildFollowUpOpeningDetailed(opts: {
  notebook: NourNotebook;
  learnerLine: string;
  call?: OpeningCall;
  modelId?: string | null;
  name?: string;
  topicTl?: string;
  topic?: string;
  address?: AddressForm;
}): Promise<FollowUpBuild & { path: 'followup_model' | 'followup_template' }> {
  const call = opts.call ?? defaultOpeningCall;
  const modelId = sessionChatModelId(opts.modelId);
  const prompt = buildFollowUpPrompt({
    notebook: opts.notebook,
    learnerLine: opts.learnerLine,
  });
  let lastRaw = '';
  let lastChecks: OpeningCheck[] = [];
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const raw = await call({ prompt, modelId });
    lastRaw = raw;
    const parsed = parseFollowUpOpening(raw);
    if (!parsed) {
      lastChecks = [{ name: 'parse', ok: false, reason: 'opening JSON could not be parsed' }];
      continue;
    }
    lastChecks = followUpOpeningChecks(
      parsed.opening,
      parsed.facts_used,
      opts.notebook.learner_facts,
      opts.notebook.learner_sentences ?? [],
    );
    if (lastChecks.some((check) => !check.ok)) continue;
    const filtered = filterSessionReply(parsed.opening, true);
    return { opening: filtered.text, raw, checks: lastChecks, path: 'followup_model' };
  }
  const template = followUpTemplate({
    name: opts.name?.trim() || 'Omar',
    topicTl: opts.topicTl?.trim() || 'as estações do ano',
    lastLayerTitleEg: lastLayerTitleEg(
      opts.topic?.trim() || opts.notebook.topic,
      opts.notebook.last_layer_id,
    ),
    address: opts.address ?? 'male',
  });
  return {
    opening: template,
    raw: lastRaw,
    checks: lastChecks,
    path: 'followup_template',
  };
}

export async function buildFollowUpOpening(opts: {
  notebook: NourNotebook;
  learnerLine: string;
  call?: OpeningCall;
  modelId?: string | null;
}): Promise<string | null> {
  const built = await buildFollowUpOpeningDetailed(opts);
  return built.opening;
}
