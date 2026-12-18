import {
  asChatStreamEvent,
  readSseStream,
  type ChatStreamEvent,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';

export type ChatTurnHandlers = {
  onDelta?: (text: string) => void;
  onStatus?: (message: string) => void;
  onMeaning?: (tl: string, ar: string) => void;
  onDone?: (ev: Extract<ChatStreamEvent, { type: 'done' }>) => void;
  onError?: (message: string) => void;
};

export async function streamChatTurn(
  body: Record<string, unknown>,
  handlers: ChatTurnHandlers,
): Promise<'ok' | 'cap' | 'error'> {
  const res = await apiFetch('/api/v2/chat/turn', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  if (res.status === 429) return 'cap';
  if (!res.ok || !res.body) {
    handlers.onError?.(`turn_${res.status}`);
    return 'error';
  }
  for await (const raw of readSseStream(res.body)) {
    const ev = asChatStreamEvent(raw);
    if (!ev) continue;
    if (ev.type === 'delta') handlers.onDelta?.(ev.text);
    else if (ev.type === 'status') handlers.onStatus?.(ev.message);
    else if (ev.type === 'meaning') handlers.onMeaning?.(ev.tl, ev.ar);
    else if (ev.type === 'done') handlers.onDone?.(ev);
    else if (ev.type === 'error') handlers.onError?.(ev.message);
  }
  return 'ok';
}
