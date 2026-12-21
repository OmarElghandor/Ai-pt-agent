import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadNourExplainPrompt, loadNourSystemPrompt } from '@/lib/v2/chat/promptFiles';
import { messagesForModel } from '@/lib/v2/chat/historyWindow';
import type { ChatMessage } from '@/lib/v2/chat/types';
import { sessionRecentMessages } from './env';
import { wordsStillToIntroduce } from './facts';
import type { TopicLayer, TopicMap } from './topicMap';
import { routeInstruction, type SessionTurnRoute } from './route';
import type { DirectorNotebook, NourSession, WordFact } from './types';

const SESSION_PATH = path.join(
  process.cwd(),
  'content/v2/chat/nour.session.md',
);

let cachedSession: string | null = null;

export function loadNourSessionPrompt(): string {
  if (cachedSession != null) return cachedSession;
  cachedSession = readFileSync(SESSION_PATH, 'utf8').trim();
  return cachedSession;
}

export function buildSessionSystem(learnerLine: string): string {
  return `${loadNourSystemPrompt()}\n\n${loadNourSessionPrompt()}\n\n${learnerLine}`;
}

export function formatLayerBlock(layer: TopicLayer): string {
  const words = layer.words
    .map((word) => `- ${word.tl} = ${word.meaning_ar}`)
    .join('\n');
  const questions = layer.questions.map((q) => `- ${q}`).join('\n');
  const recall =
    layer.recall.length > 0 ? layer.recall.join(', ') : '(none)';
  return [
    `Current layer ${layer.id}: ${layer.title_eg}`,
    'Words:',
    words,
    'Questions:',
    questions,
    `Recall: ${recall}`,
  ].join('\n');
}

export function formatNotebookBlock(notebook: DirectorNotebook): string {
  const facts =
    notebook.learner_facts.length > 0
      ? notebook.learner_facts.map((fact) => `- ${fact.text}`).join('\n')
      : '(none)';
  const style =
    notebook.style_notes.length > 0
      ? notebook.style_notes.map((note) => `- ${note}`).join('\n')
      : '(none)';
  return [
    'Notebook:',
    `Summary: ${notebook.summary || '(none)'}`,
    'Learner facts:',
    facts,
    'Progress notes:',
    notebook.progress_notes?.trim() || '(none)',
    'Style notes:',
    style,
  ].join('\n');
}

export function formatTrailer(
  notebook: DirectorNotebook,
  facts: WordFact[],
): string {
  const remaining = wordsStillToIntroduce(notebook.block_plan, facts);
  const introduce =
    notebook.block_plan.introduce.map((word) => word.tl).join(', ') || '(none)';
  const recall = notebook.block_plan.recall.join(', ') || '(none)';
  return [
    'Block plan (direction, not a script):',
    notebook.block_plan.focus,
    `Introduce: ${introduce}`,
    `Still to introduce: ${remaining.join(', ') || '(none)'}`,
    `Recall: ${recall}`,
    notebook.block_plan.revisit
      ? `Revisit: ${notebook.block_plan.revisit}`
      : 'Revisit: (none)',
  ].join('\n');
}

export type SessionModelInput = {
  system: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  prompt_chars: number;
};

export function buildSessionModelInput(opts: {
  session: NourSession;
  map: TopicMap;
  learnerLine: string;
  teach: boolean;
  route?: string;
  memoryFacts?: boolean;
}): SessionModelInput {
  const layer = opts.map.layers[opts.session.layer_index] ?? opts.map.layers[0]!;
  const historySource: ChatMessage[] = opts.session.messages.map((message) => ({
    role: message.role,
    text: message.text,
    at: message.at,
  }));
  const recent = messagesForModel(historySource, sessionRecentMessages());
  const blocks: Array<{ role: 'user' | 'assistant'; content: string }> = [
    {
      role: 'user',
      content: `(App block, not the learner)\n${formatLayerBlock(layer)}`,
    },
    {
      role: 'user',
      content: `(App block, not the learner)\n${formatNotebookBlock(opts.session.notebook)}`,
    },
    ...recent,
    {
      role: 'user',
      content: `(App block, not the learner)\n${formatTrailer(opts.session.notebook, opts.session.word_facts)}`,
    },
  ];
  if (opts.memoryFacts) {
    const facts =
      opts.session.notebook.learner_facts.length > 0
        ? opts.session.notebook.learner_facts
            .map((fact) => `- ${fact.text}`)
            .join('\n')
        : '(none)';
    blocks.push({
      role: 'user',
      content: `(App block, not the learner)\nFacts:\n${facts}\nanswer only from these facts; add nothing`,
    });
  }
  if (opts.route) {
    const instruction = routeInstruction(opts.route as SessionTurnRoute);
    if (instruction) {
      blocks.push({
        role: 'user',
        content: `(App block, not the learner)\n${instruction}`,
      });
    }
  }
  if (opts.teach && opts.route !== 'teach:why') {
    blocks.push({
      role: 'user',
      content: [
        'Follow these explanation style rules for your reply (app block, not the learner):',
        loadNourExplainPrompt().trim(),
        'Also follow the session rules and the block plan. Do not write a <task> tag.',
      ].join('\n\n'),
    });
  }
  const system = buildSessionSystem(opts.learnerLine);
  const prompt_chars =
    system.length + blocks.reduce((sum, block) => sum + block.content.length, 0);
  return { system, messages: blocks, prompt_chars };
}
