import { readFileSync } from 'node:fs';
import path from 'node:path';
import { generateText } from 'ai';
import { getV2ChatModel } from '@/lib/model';
import { normalizeTopicTl } from '../topicMap';

const FUNCTION_WORDS = new Set(
  [
    'a', 'o', 'as', 'os', 'um', 'uma', 'de', 'do', 'da', 'dos', 'das', 'em', 'no',
    'na', 'e', 'é', 'eu', 'tu', 'ele', 'ela', 'sim', 'nao', 'não', 'que', 'por',
    'para', 'com', 'meu', 'minha', 'teu', 'tua', 'muito', 'mais', 'bem', 'hoje',
    'ola', 'olá', 'obrigado', 'obrigada', 'favor', 'se', 'me', 'te',
  ].map((word) => normalizeTopicTl(word)),
);

export type SimCall = (prompt: string) => Promise<string>;

let cachedA1: Set<string> | null = null;

export function loadA1Surfaces(): Set<string> {
  if (cachedA1) return cachedA1;
  const file = path.join(
    process.cwd(),
    'content/v2/vocab/pt-PT.vocab-groups.A1.json',
  );
  const raw = JSON.parse(readFileSync(file, 'utf8')) as unknown;
  const found = new Set<string>();
  const walk = (value: unknown) => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    const row = value as Record<string, unknown>;
    if (typeof row.tl === 'string') {
      for (const part of row.tl.split(/[^\p{L}\p{N}]+/u)) {
        const key = normalizeTopicTl(part);
        if (key) found.add(key);
      }
    }
    Object.values(row).forEach(walk);
  };
  walk(raw);
  cachedA1 = found;
  return found;
}

export function latinTokens(text: string): string[] {
  return (text.match(/[A-Za-zÀ-ÖØ-öø-ÿ]+/g) ?? []).map((token) =>
    normalizeTopicTl(token),
  );
}

export function disallowedSimWords(
  text: string,
  allowed: Set<string>,
): string[] {
  return latinTokens(text).filter(
    (token) => token && !allowed.has(token) && !FUNCTION_WORDS.has(token),
  );
}

export function rememberHeard(allowed: Set<string>, text: string): void {
  for (const token of latinTokens(text)) allowed.add(token);
}

export function simPrompt(opts: {
  allowed: string[];
  visible: string;
  instruction?: string | null;
}): string {
  return [
    'You are Omar, an Egyptian man in Lisbon, weak A1.',
    'You know only the Portuguese words in this list:',
    opts.allowed.join(', '),
    'Answer in 1–8 words.',
    'Make typical Egyptian-learner mistakes in about 40% of your Portuguese answers: missing do/da/à, gender agreement, a missing verb.',
    'When you lack a word, ask in Egyptian «إزاي أقول…» or answer in Arabic.',
    'What you can see:',
    opts.visible,
    opts.instruction ? `This turn, follow this instruction: ${opts.instruction}` : 'Reply naturally.',
    'Return only the learner message.',
  ].join('\n');
}

export async function defaultSimCall(prompt: string): Promise<string> {
  const modelId =
    process.env.V2_SESSION_LEARNER_SIM_MODEL?.trim() ||
    'Qwen/Qwen3-235B-A22B-Instruct-2507';
  const result = await generateText({
    model: getV2ChatModel(modelId),
    prompt,
    maxOutputTokens: 80,
    temperature: 0.7,
  });
  return (result.text ?? '').trim();
}

export async function nextSimMessage(opts: {
  allowed: Set<string>;
  visible: string;
  instruction?: string | null;
  call?: SimCall;
}): Promise<{ text: string; leak: boolean; regenerated: boolean }> {
  const call = opts.call ?? defaultSimCall;
  const prompt = simPrompt({
    allowed: [...opts.allowed].slice(0, 2000),
    visible: opts.visible,
    instruction: opts.instruction,
  });
  let text = await call(prompt);
  let regenerated = false;
  if (disallowedSimWords(text, opts.allowed).length > 0) {
    regenerated = true;
    text = await call(`${prompt}\nYour previous reply used a word outside the list. Reply again using only allowed words.`);
  }
  const leak = disallowedSimWords(text, opts.allowed).length > 0;
  return { text, leak, regenerated };
}
