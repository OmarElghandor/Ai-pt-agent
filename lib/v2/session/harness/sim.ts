import { readFileSync } from 'node:fs';
import path from 'node:path';
import { generateText } from 'ai';
import { getV2ChatModel } from '@/lib/model';
import { normalizeTopicTl } from '../topicMap';

const A1_CORE = [
  'ola',
  'olá',
  'tudo',
  'bem',
  'sim',
  'nao',
  'não',
  'obrigado',
  'obrigada',
  'eu',
  'tu',
  'e',
  'é',
];

const NAMES = [
  'nour',
  'omar',
  'lisboa',
  'alexandria',
  'egito',
  'portugal',
];

const FUNCTION_WORDS = new Set(
  [
    'a', 'o', 'as', 'os', 'um', 'uma', 'de', 'do', 'da', 'dos', 'das', 'em', 'no',
    'na', 'e', 'é', 'eu', 'tu', 'ele', 'ela', 'sim', 'nao', 'não', 'que', 'por',
    'para', 'com', 'meu', 'minha', 'teu', 'tua', 'muito', 'mais', 'bem', 'hoje',
    'ola', 'olá', 'obrigado', 'obrigada', 'favor', 'se', 'me', 'te',
    ...A1_CORE,
    ...NAMES,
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
  for (const word of FUNCTION_WORDS) found.add(word);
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

function contentTokens(text: string): string[] {
  const latin = latinTokens(text);
  const arabic = text.match(/[\u0600-\u06FF]+/g) ?? [];
  return [...latin, ...arabic.map((token) => token.trim())].filter(Boolean);
}

export function overlapRatio(learner: string, nour: string): number {
  const left = contentTokens(learner);
  if (left.length === 0) return 0;
  const right = new Set(contentTokens(nour));
  const hit = left.filter((token) => right.has(token)).length;
  return hit / left.length;
}

export function echoesNour(learner: string, nourLast: string): boolean {
  if (!nourLast.trim() || !learner.trim()) return false;
  return overlapRatio(learner, nourLast) > 0.7;
}

export function repeatsSelf(learner: string, previous: string[]): boolean {
  const needle = learner.trim().toLowerCase();
  if (!needle) return false;
  return previous.slice(-3).some((row) => row.trim().toLowerCase() === needle);
}

export function simPrompt(opts: {
  allowed: string[];
  visible: string;
  instruction?: string | null;
  turn?: number;
}): string {
  return [
    'You are Omar, an Egyptian man in Lisbon, weak A1.',
    'You are Omar; you are talking to Nour.',
    'Answer what Nour just asked. Greet only at turn 1.',
    'You know only the Portuguese words in this list:',
    opts.allowed.join(', '),
    'Answer in 1–8 words.',
    'Make typical Egyptian-learner mistakes in about 40% of your Portuguese answers: missing do/da/à, gender agreement, a missing verb.',
    'When you lack a word, ask in Egyptian «إزاي أقول…» or answer in Arabic.',
    'What you can see:',
    opts.visible,
    opts.turn != null ? `This is turn ${opts.turn}.` : '',
    opts.instruction ? `This turn, follow this instruction: ${opts.instruction}` : 'Reply naturally.',
    'Return only the learner message.',
  ]
    .filter(Boolean)
    .join('\n');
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
  nourLast?: string;
  previousLearner?: string[];
  turn?: number;
}): Promise<{ text: string; leak: boolean; regenerated: boolean; echo: boolean; repeat: boolean }> {
  const call = opts.call ?? defaultSimCall;
  const prompt = simPrompt({
    allowed: [...opts.allowed].slice(0, 2000),
    visible: opts.visible,
    instruction: opts.instruction,
    turn: opts.turn,
  });
  let text = await call(prompt);
  let regenerated = false;
  const bad = (value: string) =>
    disallowedSimWords(value, opts.allowed).length > 0 ||
    echoesNour(value, opts.nourLast ?? '') ||
    repeatsSelf(value, opts.previousLearner ?? []);
  if (bad(text)) {
    regenerated = true;
    text = await call(
      `${prompt}\nYour previous reply was not usable. Answer Nour's last question in your own words. Do not repeat her question or your earlier messages.`,
    );
  }
  const leak = disallowedSimWords(text, opts.allowed).length > 0;
  return {
    text,
    leak,
    regenerated,
    echo: echoesNour(text, opts.nourLast ?? ''),
    repeat: repeatsSelf(text, opts.previousLearner ?? []),
  };
}
