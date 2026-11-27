import { convoPromptBudgetTestExtraText } from '@/lib/v2/convo/prompt/build';
import type {
  BuildConvoPromptResult,
  ConvoPromptPart,
} from '@/lib/v2/convo/prompt/types';
import type { ConvoExchange } from '@/lib/v2/convo/session';
import { TUTOR_CHARACTER_RULES } from './characterRules';

export type BuildTutorPromptInput = {
  personaJson: string;
  topicTitle: string;
  place?: string | null;
  facts?: string[];
  eventLine: string;
  nowLine: string;
  lastExchanges: ConvoExchange[];
  learnerAnswer: string;
};

function threadBlock(input: BuildTutorPromptInput): string {
  const lines = [`Topic: ${input.topicTitle || 'conversa'}.`];
  if (input.place?.trim()) {
    lines.push(`Place: ${input.place.trim()}.`);
  }
  const facts = (input.facts ?? []).slice(0, 5);
  if (facts.length > 0) {
    lines.push(`Facts about the learner: ${facts.join('; ')}`);
  }
  return lines.join('\n');
}

function exchangesBlock(exchanges: ConvoExchange[]): string {
  const last = exchanges.slice(-3);
  if (last.length === 0) return '(none yet)';
  return last
    .map((e) => `${e.role === 'character' ? 'Char' : 'Learner'}: ${e.tl}`)
    .join('\n');
}

/**
 * v5 tutor prompt: PERSONA / THREAD / EVENT / NOW / LAST 3 / ANSWER.
 * Constant size — nothing else is added.
 */
export function buildTutorPrompt(
  input: BuildTutorPromptInput,
): BuildConvoPromptResult {
  const persona = input.personaJson?.trim() || '{"note":"persona missing"}';
  const characterText = `${persona}\n\n${TUTOR_CHARACTER_RULES}${convoPromptBudgetTestExtraText()}`;
  const eventLine = input.eventLine?.trim() || 'learner replied';
  const nowLine = input.nowLine?.trim() || 'chat freely';

  const parts: ConvoPromptPart[] = [
    {
      index: 1,
      label: 'PERSONA',
      text: characterText,
      cache: true,
    },
    {
      index: 2,
      label: 'THREAD',
      text: threadBlock(input),
      cache: true,
    },
    {
      index: 3,
      label: 'EVENT',
      text: eventLine,
      cache: false,
    },
    {
      index: 4,
      label: 'NOW',
      text: nowLine,
      cache: false,
    },
    {
      index: 5,
      label: 'LAST 3 EXCHANGES',
      text: exchangesBlock(input.lastExchanges),
      cache: false,
    },
    {
      index: 6,
      label: 'ANSWER',
      text: [
        'Output EG:/PT: segments, then:',
        'AR: <MSA of the reply>',
        'GOALS: <ids or ->',
        `Learner just said: ${input.learnerAnswer.trim() || '(ready)'}`,
      ].join('\n'),
      cache: false,
    },
  ];

  const assembled = parts.map((p) => `${p.label}\n${p.text}`).join('\n\n');
  return { parts, assembled };
}

/** Convert tutor prompt parts to system + user messages (same shape as free). */
export function tutorPromptPartsToMessages(built: BuildConvoPromptResult): {
  system: string;
  prompt: string;
} {
  const system = built.parts
    .filter((p) => p.cache)
    .map((p) => `${p.label}\n${p.text}`)
    .join('\n\n');
  const prompt = built.parts
    .filter((p) => !p.cache)
    .map((p) => `${p.label}\n${p.text}`)
    .join('\n\n');
  return { system, prompt };
}
