import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SYSTEM_PATH = join(
  process.cwd(),
  'content/v2/chat/nour.system.md',
);
const TEACH_PATH = join(process.cwd(), 'content/v2/chat/nour.teach.md');
const EXPLAIN_PATH = join(process.cwd(), 'content/v2/chat/nour.explain.md');
const CHAT_PATH = join(process.cwd(), 'content/v2/chat/nour.chat.md');

let cachedSystem: string | null = null;
let cachedTeach: string | null = null;
let cachedExplain: string | null = null;
let cachedChat: string | null = null;

export function loadNourSystemPrompt(): string {
  if (cachedSystem != null) return cachedSystem;
  cachedSystem = readFileSync(SYSTEM_PATH, 'utf8').trim();
  return cachedSystem;
}

/** Teach addendum — custom-lesson turns (§3.2c). */
export function loadNourTeachPrompt(): string {
  if (cachedTeach != null) return cachedTeach;
  cachedTeach = readFileSync(TEACH_PATH, 'utf8').trim();
  return cachedTeach;
}

/** Explain addendum — free-talk explanation turns (§0). */
export function loadNourExplainPrompt(): string {
  if (cachedExplain != null) return cachedExplain;
  cachedExplain = readFileSync(EXPLAIN_PATH, 'utf8').trim();
  return cachedExplain;
}

/** Chat addendum — only appended on normal (non-teach) turns. */
export function loadNourChatPrompt(): string {
  if (cachedChat != null) return cachedChat;
  cachedChat = readFileSync(CHAT_PATH, 'utf8').trim();
  return cachedChat;
}

/** Ephemeral chat trailer after history (not saved). */
export function buildChatTrailerMessage(chatMd: string): string {
  return [
    'Follow these chat rules for your reply to the learner message above (this block is from the app, not the learner):',
    chatMd.trim(),
  ].join('\n\n');
}

/** System prompt for a turn: base + optional teach addendum (legacy helper). */
export function buildNourSystemPrompt(teach: boolean): string {
  const base = loadNourSystemPrompt();
  if (!teach) return base;
  return `${base}\n\n${loadNourTeachPrompt()}`;
}
