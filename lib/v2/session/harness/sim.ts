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
  const stripped = text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ');
  return (stripped.match(/[A-Za-z]+/g) ?? []).map((token) =>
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
  return previous.slice(-3).some((row) => {
    if (row.trim().toLowerCase() === needle) return true;
    return overlapRatio(learner, row) >= 0.8 || overlapRatio(row, learner) >= 0.8;
  });
}

const FRANCO_RE =
  /\b(ezzay|izay|ezay|azay|ezzayak|izzayak|akoul|a2ol|a2oul|a2ool|akol|ezayak)\b/i;

export function hasFrancoArabic(text: string): boolean {
  return FRANCO_RE.test(text);
}

export function hasPortugueseToken(text: string): boolean {
  return /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(text);
}

export function arabicOnlyMessage(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text) && !hasPortugueseToken(text);
}

const FUSHA_RE = /بذهب|أذهب|هذا|الذي|إلى|لماذا|كيف حالك/;

export function hasFusha(text: string): boolean {
  return FUSHA_RE.test(text);
}

export function scriptedArabicTurn(instruction: string | null | undefined): boolean {
  if (!instruction?.trim()) return false;
  return /arabic|egyptian|ليه |مش فاهم|فاكرة|إزاي|خلاص|أنا من|بروح|امبارح/i.test(
    instruction,
  );
}

export function mainlyGreeting(text: string): boolean {
  const folded = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}\s\u0600-\u06FF]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!folded) return false;
  const greeting =
    /\b(ola|oi|tudo bem|bom dia|boa tarde)\b/.test(folded) ||
    /إزيك|ازيك|اهلا|أهلا/.test(text);
  if (!greeting) return false;
  const tokens = folded.split(' ').filter(Boolean);
  return tokens.length <= 6;
}

export function followsInstruction(text: string, instruction: string | null): boolean {
  if (!instruction?.trim()) return Boolean(text.trim());
  if (!text.trim()) return false;
  if (/arabic only|egyptian arabic only/i.test(instruction)) {
    const latin = /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(text);
    return /[\u0600-\u06FF]/.test(text) && !latin && !/[?؟]/.test(text);
  }
  if (/greet/i.test(instruction)) return mainlyGreeting(text) || Boolean(text.trim());
  return true;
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
    'Answer what Nour just asked. Greet only at turn 1. After turn 1 do not greet again.',
    'Write Arabic in Arabic script only. Do not write Franco-Arabic such as ezzay or a2ol.',
    'You know only the Portuguese words in this list:',
    opts.allowed.join(', '),
    'Answer in 1–8 words.',
    'Make typical Egyptian-learner mistakes in about 40% of your Portuguese answers: missing do/da/à, gender agreement, a missing verb.',
    'On a free turn, write Portuguese. Broken Portuguese is fine. A Portuguese and Egyptian mix is fine.',
    'Arabic-only is allowed only when the instruction asks for Arabic, or at most once in 6 free turns when you lack a word.',
    'Arabic is Egyptian, never Fusha. Do not write بذهب or similar Fusha forms.',
    'When you lack a word, ask in Egyptian «إزاي أقول…».',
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
  fallback?: string | null;
  arabicOnlyUsed?: number;
}): Promise<{
  text: string;
  leak: boolean;
  regenerated: boolean;
  echo: boolean;
  repeat: boolean;
  greeting: boolean;
  franco: boolean;
  simFallback: boolean;
  simArabicOnly: boolean;
}> {
  const call = opts.call ?? defaultSimCall;
  const previous = (opts.previousLearner ?? []).slice(-3);
  const prompt = [
    simPrompt({
      allowed: [...opts.allowed].slice(0, 2000),
      visible: opts.visible,
      instruction: opts.instruction,
      turn: opts.turn,
    }),
    previous.length
      ? `Your last messages (don't repeat these):\n${previous.map((row) => `- ${row}`).join('\n')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
  let text = await call(prompt);
  let regenerated = false;
  const greeting =
    (opts.turn ?? 1) > 1 && !opts.instruction && mainlyGreeting(text);
  const franco = hasFrancoArabic(text);
  const bad = (value: string) =>
    disallowedSimWords(value, opts.allowed).length > 0 ||
    echoesNour(value, opts.nourLast ?? '') ||
    repeatsSelf(value, opts.previousLearner ?? []) ||
    ((opts.turn ?? 1) > 1 && !opts.instruction && mainlyGreeting(value)) ||
    hasFrancoArabic(value) ||
    !followsInstruction(value, opts.instruction ?? null);
  const freePlay = !opts.instruction;
  const arabicBlocked =
    freePlay &&
    arabicOnlyMessage(text) &&
    (opts.arabicOnlyUsed ?? 0) >= 1;
  if (bad(text) || arabicBlocked || (freePlay && hasFusha(text))) {
    regenerated = true;
    text = await call(
      `${prompt}\nYour previous reply was not usable. Answer Nour's last question in Portuguese, in your own words. Broken Portuguese is fine. Do not answer in Arabic only. Do not repeat her question or your earlier messages. Do not greet. Write Arabic in Arabic script only.`,
    );
  }
  const simArabicOnly =
    freePlay && arabicOnlyMessage(text) && (opts.arabicOnlyUsed ?? 0) >= 1;
  let simFallback = false;
  if (opts.instruction && bad(text) && opts.fallback?.trim()) {
    text = opts.fallback.trim();
    simFallback = true;
  }
  const leak = disallowedSimWords(text, opts.allowed).length > 0;
  return {
    text,
    leak,
    regenerated,
    echo: echoesNour(text, opts.nourLast ?? ''),
    repeat: repeatsSelf(text, opts.previousLearner ?? []),
    greeting: greeting || ((opts.turn ?? 1) > 1 && !opts.instruction && mainlyGreeting(text)),
    franco: franco || hasFrancoArabic(text),
    simFallback,
    simArabicOnly,
  };
}
