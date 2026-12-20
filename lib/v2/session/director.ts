import { generateText } from 'ai';
import { getV2ChatModel, parseV2ChatModelSpec, ANTHROPIC_NO_THINKING } from '@/lib/model';
import { extractUsageTokenCounts } from '@/lib/v2/chat/usageTokens';
import { sessionDirectorModelId } from './env';
import { sessionCostDetails } from './prices';
import {
  allTopicWords,
  findTopicBrazilian,
  normalizeTopicTl,
  type TopicMap,
} from './topicMap';
import type {
  DirectorDecision,
  DirectorLog,
  DirectorNotebook,
  LearnerFact,
  NourSession,
  PlanWord,
  SessionMetrics,
} from './types';

const ARABIC_RE =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

export type DirectorModelResult = {
  raw: string;
  input_tokens: number | null;
  output_tokens: number | null;
  cached_input_tokens: number | null;
};

export type DirectorCall = (opts: {
  system: string;
  prompt: string;
  modelId: string;
}) => Promise<DirectorModelResult>;

export type ValidatedDirector = {
  notebook: DirectorNotebook;
  decision: DirectorDecision;
  invented: LearnerFact[];
  dropped_words: string[];
};

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function mapWord(map: TopicMap, tl: string): PlanWord | null {
  const key = normalizeTopicTl(tl);
  for (const word of allTopicWords(map)) {
    if (normalizeTopicTl(word.tl) === key) {
      return {
        tl: word.tl,
        meaning_ar: word.meaning_ar,
        concept_en: word.concept_en,
      };
    }
    for (const part of word.tl.split('/')) {
      if (normalizeTopicTl(part) === key) {
        return {
          tl: word.tl,
          meaning_ar: word.meaning_ar,
          concept_en: word.concept_en,
        };
      }
    }
  }
  return null;
}

function earlierWord(map: TopicMap, layerIndex: number, tl: string): boolean {
  const key = normalizeTopicTl(tl);
  for (let i = 0; i < layerIndex; i += 1) {
    for (const word of map.layers[i]?.words ?? []) {
      if (normalizeTopicTl(word.tl) === key) return true;
      if (word.tl.split('/').some((part) => normalizeTopicTl(part) === key)) {
        return true;
      }
    }
  }
  return false;
}

export function buildDirectorPrompt(session: NourSession, map: TopicMap): string {
  const since = Math.max(0, session.last_director_message_index - 12);
  const slice = session.messages.slice(since).map((message, offset) => {
    const index = since + offset;
    return `${index} ${message.role}: ${message.text}`;
  });
  const layers = map.layers
    .map((layer) => {
      const words = layer.words
        .map((word) => `${word.tl} = ${word.meaning_ar} (${word.concept_en})`)
        .join('; ');
      return `${layer.id} ${layer.title_eg}: ${words} | recall: ${layer.recall.join(', ') || 'none'} | plan: ${layer.default_plan}`;
    })
    .join('\n');
  const facts = session.word_facts
    .map(
      (fact) =>
        `${fact.tl}: heard ${fact.heard}, used ${fact.used}, struggled ${fact.struggled}, recalled ${fact.recalled}`,
    )
    .join('\n');
  return [
    'You are the session director. Return one JSON object only.',
    'Fields: summary (<=120 words), learner_facts[{text, source_index}], decision (stay|next_layer|extend|wrap), block_plan{focus, introduce[{tl, meaning_ar, concept_en}], recall[], revisit}, style_notes[].',
    'learner_facts source_index must be the index of a learner message below. Do not invent facts.',
    'introduce: 0-3 words from the map, or up to 2 new pt-PT words with meaning_ar and concept_en.',
    'recall: 0-2 earlier words. style_notes: 0-2 short lines.',
    'Topic map:',
    layers,
    'Current notebook:',
    JSON.stringify(session.notebook),
    'Code facts:',
    facts,
    'Messages (index role: text):',
    ...slice,
  ].join('\n');
}

export function validateDirectorOutput(
  raw: string,
  session: NourSession,
  map: TopicMap,
): { ok: true; value: ValidatedDirector } | { ok: false; reason: string } {
  let parsed: unknown;
  try {
    const trimmed = raw.trim().replace(/^```json\s*/i, '').replace(/```$/i, '');
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, reason: 'invalid JSON' };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, reason: 'JSON root must be an object' };
  }
  const obj = parsed as Record<string, unknown>;
  const summary = typeof obj.summary === 'string' ? obj.summary.trim() : '';
  if (!summary) return { ok: false, reason: 'summary required' };
  if (wordCount(summary) > 120) return { ok: false, reason: 'summary over 120 words' };

  const decision = obj.decision;
  if (
    decision !== 'stay' &&
    decision !== 'next_layer' &&
    decision !== 'extend' &&
    decision !== 'wrap'
  ) {
    return { ok: false, reason: 'decision must be stay, next_layer, extend or wrap' };
  }

  const planRaw = obj.block_plan;
  if (!planRaw || typeof planRaw !== 'object') {
    return { ok: false, reason: 'block_plan required' };
  }
  const plan = planRaw as Record<string, unknown>;
  const focus = typeof plan.focus === 'string' ? plan.focus.trim() : '';
  if (!focus) return { ok: false, reason: 'block_plan.focus required' };

  const introduceIn = Array.isArray(plan.introduce) ? plan.introduce : null;
  if (!introduceIn) return { ok: false, reason: 'block_plan.introduce must be an array' };
  if (introduceIn.length > 3) {
    return { ok: false, reason: 'introduce has more than 3 words' };
  }

  const introduce: PlanWord[] = [];
  const dropped_words: string[] = [];
  let newWords = 0;
  for (const item of introduceIn) {
    if (!item || typeof item !== 'object') {
      dropped_words.push('introduce item is not an object');
      continue;
    }
    const row = item as Record<string, unknown>;
    const tl = typeof row.tl === 'string' ? row.tl.trim() : '';
    if (!tl) {
      dropped_words.push('introduce word missing tl');
      continue;
    }
    const known = mapWord(map, tl);
    if (known) {
      introduce.push(known);
      continue;
    }
    const meaning = typeof row.meaning_ar === 'string' ? row.meaning_ar.trim() : '';
    const concept = typeof row.concept_en === 'string' ? row.concept_en.trim() : '';
    const bad =
      !meaning ||
      !concept ||
      ARABIC_RE.test(tl) ||
      Boolean(findTopicBrazilian(tl));
    if (bad || newWords >= 2) {
      dropped_words.push(tl);
      continue;
    }
    newWords += 1;
    introduce.push({ tl, meaning_ar: meaning, concept_en: concept });
  }

  const recallIn = Array.isArray(plan.recall) ? plan.recall : [];
  if (recallIn.length > 2) return { ok: false, reason: 'recall has more than 2 words' };
  const recall: string[] = [];
  for (const item of recallIn) {
    if (typeof item !== 'string' || !item.trim()) {
      return { ok: false, reason: 'recall words must be strings' };
    }
    if (!earlierWord(map, session.layer_index, item)) {
      dropped_words.push(`recall:${item.trim()}`);
      continue;
    }
    recall.push(item.trim());
  }

  let revisit: string | null = null;
  if (plan.revisit != null) {
    if (typeof plan.revisit !== 'string') {
      return { ok: false, reason: 'revisit must be a string or null' };
    }
    revisit = plan.revisit.trim() || null;
  }

  const styleIn = Array.isArray(obj.style_notes) ? obj.style_notes : [];
  if (styleIn.length > 2) return { ok: false, reason: 'style_notes has more than 2 lines' };
  const style_notes = styleIn
    .filter((note): note is string => typeof note === 'string' && note.trim().length > 0)
    .map((note) => note.trim())
    .slice(0, 2);

  const factsIn = Array.isArray(obj.learner_facts) ? obj.learner_facts : [];
  const learner_facts: LearnerFact[] = [];
  const invented: LearnerFact[] = [];
  for (const item of factsIn) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const text = typeof row.text === 'string' ? row.text.trim() : '';
    const source = Number(row.source_index);
    if (!text || !Number.isInteger(source)) {
      invented.push({ text: text || '(missing)', source_index: source });
      continue;
    }
    const message = session.messages[source];
    if (!message || message.role !== 'user') {
      invented.push({ text, source_index: source });
      continue;
    }
    learner_facts.push({ text, source_index: source });
  }

  return {
    ok: true,
    value: {
      decision,
      invented,
      dropped_words,
      notebook: {
        summary,
        learner_facts,
        style_notes,
        block_plan: { focus, introduce, recall, revisit },
      },
    },
  };
}

export async function callDirectorModel(opts: {
  system: string;
  prompt: string;
  modelId: string;
}): Promise<DirectorModelResult> {
  const spec = parseV2ChatModelSpec(opts.modelId, null);
  const result = await generateText({
    model: getV2ChatModel(opts.modelId),
    system: opts.system,
    prompt: opts.prompt,
    maxOutputTokens: 700,
    ...(spec.provider === 'anthropic'
      ? { providerOptions: ANTHROPIC_NO_THINKING }
      : { temperature: 0.2 }),
  });
  const counts = extractUsageTokenCounts(result.usage);
  return {
    raw: result.text ?? '',
    input_tokens: counts.inputTokens,
    output_tokens: counts.outputTokens,
    cached_input_tokens: counts.cachedInputTokens,
  };
}

export async function runDirectorOnce(opts: {
  session: NourSession;
  map: TopicMap;
  trigger: string;
  modelId?: string | null;
  call?: DirectorCall;
}): Promise<{
  log: DirectorLog;
  notebook: DirectorNotebook | null;
  decision: DirectorDecision | null;
  metrics: SessionMetrics;
}> {
  const modelId = sessionDirectorModelId(opts.modelId);
  const call = opts.call ?? callDirectorModel;
  const prompt = buildDirectorPrompt(opts.session, opts.map);
  const system = 'Return only valid JSON for the nour-led session director.';

  let lastReason = 'director failed';
  let lastRaw = '';
  let inputTokens: number | null = null;
  let outputTokens: number | null = null;
  let cachedTokens: number | null = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const retryNote =
      attempt === 0 ? '' : `\nPrevious output failed validation: ${lastReason}. Return corrected JSON only.`;
    const result = await call({
      system,
      prompt: prompt + retryNote,
      modelId,
    });
    lastRaw = result.raw;
    inputTokens = result.input_tokens;
    outputTokens = result.output_tokens;
    cachedTokens = result.cached_input_tokens;
    const checked = validateDirectorOutput(result.raw, opts.session, opts.map);
    if (checked.ok) {
      const log: DirectorLog = {
        trigger: opts.trigger,
        input_tokens: inputTokens,
        output: checked.value.notebook,
        validation: checked.value.dropped_words.length
          ? `ok; dropped words: ${checked.value.dropped_words.join(', ')}`
          : 'ok',
        applied_from_turn: null,
        invented_fact_drops: checked.value.invented,
        decision: checked.value.decision,
      };
      return {
        log,
        notebook: checked.value.notebook,
        decision: checked.value.decision,
        metrics: {
          model: modelId,
          route: 'director',
          input_tokens: inputTokens,
          output_tokens: outputTokens,
          cached_input_tokens: cachedTokens,
          ttft_ms: 0,
          total_ms: 0,
          cost_usd: sessionCostDetails(modelId, {
            input_tokens: inputTokens,
            output_tokens: outputTokens,
            cached_input_tokens: cachedTokens,
          }).usd,
          warnings: sessionCostDetails(modelId, {
            input_tokens: inputTokens,
            output_tokens: outputTokens,
            cached_input_tokens: cachedTokens,
          }).warnings,
        },
      };
    }
    lastReason = checked.reason;
  }

  return {
    log: {
      trigger: opts.trigger,
      input_tokens: inputTokens,
      output: lastRaw,
      validation: lastReason,
      applied_from_turn: null,
      invented_fact_drops: [],
    },
    notebook: null,
    decision: null,
    metrics: {
      model: modelId,
      route: 'director',
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      cached_input_tokens: cachedTokens,
      ttft_ms: 0,
      total_ms: 0,
      cost_usd: sessionCostDetails(modelId, {
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        cached_input_tokens: cachedTokens,
      }).usd,
      warnings: sessionCostDetails(modelId, {
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        cached_input_tokens: cachedTokens,
      }).warnings,
    },
  };
}
