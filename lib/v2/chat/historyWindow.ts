import type { ChatMessage } from './types';

export const CHAT_HISTORY_LIMIT = 30;
/** Free-talk explain / teach SKU turns — keep flat as the chat grows (§0.1 cost). */
export const TEACH_HISTORY_LIMIT = 6;

export function messagesForModel(
  messages: ChatMessage[],
  limit: number = CHAT_HISTORY_LIMIT,
): Array<{ role: 'user' | 'assistant'; content: string }> {
  return messages.slice(-limit).map((m) => ({
    role: m.role,
    content: m.text,
  }));
}
