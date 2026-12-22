import {
  asNourSessionStreamEvent,
  parseSseChunk,
  readSseStream,
  type NourSessionStreamEvent,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';

export type NourSessionTurnHandlers = {
  onDelta?: (text: string) => void;
  onDone?: (ev: Extract<NourSessionStreamEvent, { type: 'done' }>) => void;
  onError?: (message: string) => void;
};

function dispatchEvent(raw: unknown, handlers: NourSessionTurnHandlers): void {
  const ev = asNourSessionStreamEvent(raw);
  if (!ev) return;
  if (ev.type === 'delta') handlers.onDelta?.(ev.text);
  else if (ev.type === 'done') handlers.onDone?.(ev);
  else if (ev.type === 'error') handlers.onError?.(ev.message);
}

export async function streamNourSessionTurn(
  body: { session_id: string; text: string },
  handlers: NourSessionTurnHandlers,
): Promise<'ok' | 'error'> {
  const res = await apiFetch('/api/v2/session/turn', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    handlers.onError?.(`turn_${res.status}`);
    return 'error';
  }
  if (res.body && typeof res.body.getReader === 'function') {
    for await (const raw of readSseStream(res.body)) {
      dispatchEvent(raw, handlers);
    }
    return 'ok';
  }
  // Fallback for React Native runtimes without ReadableStream on fetch
  const rawText = await res.text();
  if (rawText.trim()) {
    const { events } = parseSseChunk(`${rawText}\n\n`);
    for (const raw of events) {
      dispatchEvent(raw, handlers);
    }
  }
  return 'ok';
}
