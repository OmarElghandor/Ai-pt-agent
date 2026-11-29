import type { ChatStreamEvent } from './types';

export function encodeChatSse(event: ChatStreamEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}
