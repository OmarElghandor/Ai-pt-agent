import type { ChatMessage } from './types';

export const CHAT_HISTORY_LIMIT = 30;
export const TEACH_HISTORY_LIMIT = 16;

export function messagesForModel(
  messages: ChatMessage[],
  limit: number = CHAT_HISTORY_LIMIT,
): Array<{ role: 'user' | 'assistant'; content: string }> {
  return messages.slice(-limit).map((m) => ({
    role: m.role,
    content: m.text,
  }));
}
