import { generateText } from 'ai';
import { ANTHROPIC_NO_THINKING, getExplainModel } from '@/lib/model';
import type { ExplainCaller, ExplainCallerInput, ExplainModelRaw } from './types';

const SYSTEM = `You explain European Portuguese (pt-PT) to Egyptian Arabic learners.
Return ONLY JSON with keys:
sentence_tl, meaning_eg, why_eg, why_parts[{text,group}], example_tl, example_eg,
table[{person,tl,irregular}] (5 rows eu tu ele nos eles when explaining a verified verb),
formula, compare[{title,lines}], mistake{wrong,right,note_eg}, try_eg, try_tl, lemma.
Never include "say" or Arabic-letter transliteration.
Use pt-PT only (tu/estás/telemóvel — not você/celular).
Groups for why_parts: verb|prep|pron|a|b|neutral.
Keep answers short.`;

function parseJsonObject(text: string): ExplainModelRaw {
  const trimmed = text.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fence?.[1]?.trim() || trimmed;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return {};
  try {
    return JSON.parse(body.slice(start, end + 1)) as ExplainModelRaw;
  } catch {
    return {};
  }
}

export async function liveExplainCaller(
  input: ExplainCallerInput,
): Promise<ExplainModelRaw> {
  const prompt = [
    `kind: ${input.kind}`,
    `level: ${input.level}`,
    `question: ${input.question}`,
    `last3:\n${input.last3.join('\n') || '(none)'}`,
    `grounding:\n${input.grounding || '(none)'}`,
    input.retryNote ? `fix: ${input.retryNote}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const result = await generateText({
    model: getExplainModel(),
    system: SYSTEM,
    prompt,
    maxOutputTokens: 1200,
    providerOptions: ANTHROPIC_NO_THINKING,
  });
  return parseJsonObject(result.text);
}

/** Deterministic stub for tests / offline. */
export function stubExplainCaller(
  overrides?: Partial<ExplainModelRaw>,
): ExplainCaller {
  return async (input) => {
    const lemma =
      overrides?.lemma ||
      (/\bestar\b/i.test(input.question) ? 'estar' : undefined);
    return {
      sentence_tl:
        overrides?.sentence_tl ??
        (input.kind === 'howto' ? 'Quanto custa isto?' : ''),
      meaning_eg: overrides?.meaning_eg ?? 'بكام دي؟',
      why_eg:
        overrides?.why_eg ??
        'quanto = بكام · custa من custar · isto قريب',
      why_parts: overrides?.why_parts,
      example_tl: overrides?.example_tl ?? 'Quanto custa a camisola?',
      formula: overrides?.formula,
      table: overrides?.table ??
        (lemma === 'estar'
          ? [
              { person: 'eu', tl: 'estouX' }, // wrong — validate swaps
              { person: 'tu', tl: 'estás' },
              { person: 'ele', tl: 'está' },
              { person: 'nos', tl: 'estamos' },
              { person: 'eles', tl: 'estão' },
            ]
          : undefined),
      mistake: overrides?.mistake ?? {
        wrong: 'Sou cansado',
        right: 'Estou cansado',
      },
      try_eg: overrides?.try_eg ?? 'نجرّبها؟',
      try_tl: overrides?.try_tl ?? 'Como estás?',
      lemma,
      say: 'must-be-stripped',
      ...overrides,
    };
  };
}
