/**
 * Parse Server-Sent Events buffer chunks (`data: …\\n\\n`).
 * Pure — no fetch; callers feed the growing string buffer.
 */
export function parseSseChunk(buffer: string): {
  events: unknown[];
  rest: string;
} {
  const events: unknown[] = [];
  const parts = buffer.split('\n\n');
  const rest = parts.pop() ?? '';
  for (const part of parts) {
    for (const line of part.split('\n')) {
      if (line.startsWith('data: ')) {
        try {
          events.push(JSON.parse(line.slice(6)));
        } catch {
          // ignore malformed event
        }
      }
    }
  }
  return { events, rest };
}

/** Consume a ReadableStream of SSE bytes, yielding parsed JSON payloads. */
export async function* readSseStream(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const { events, rest } = parseSseChunk(buffer);
    buffer = rest;
    for (const ev of events) yield ev;
  }
  if (buffer.trim()) {
    const { events } = parseSseChunk(buffer + '\n\n');
    for (const ev of events) yield ev;
  }
}
