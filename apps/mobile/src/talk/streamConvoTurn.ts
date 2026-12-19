import { readNdjsonStream } from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';

export type ConvoBubble = {
  id: string;
  role: 'character' | 'learner' | 'coach';
  text: string;
  meaning?: string;
  streaming?: boolean;
};

export type ConvoStreamState = {
  bubbles: ConvoBubble[];
  streamId: string | null;
};

function nid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/** Minimal NDJSON reducer for role-play call UI. */
export function reduceConvoEvent(
  state: ConvoStreamState,
  raw: unknown,
): ConvoStreamState {
  if (!raw || typeof raw !== 'object') return state;
  const ev = raw as { type?: string; text?: string; tl?: string; eg?: string; ar?: string; pt?: string };
  let { bubbles, streamId } = state;

  if (ev.type === 'reaction_reset') {
    const text = typeof ev.text === 'string' ? ev.text : '';
    if (!text) {
      if (!streamId) return state;
      bubbles = bubbles.filter((b) => {
        if (b.id !== streamId || b.role !== 'character') return true;
        return Boolean(b.text.trim()) && !b.streaming;
      });
      return { bubbles, streamId: null };
    }
    if (streamId) {
      bubbles = bubbles.map((b) =>
        b.id === streamId && b.role === 'character'
          ? { ...b, text, streaming: true }
          : b,
      );
      return { bubbles, streamId };
    }
    const id = nid('char');
    return {
      bubbles: [...bubbles, { id, role: 'character', text, streaming: true }],
      streamId: id,
    };
  }

  if (ev.type === 'reaction_delta' && typeof ev.text === 'string') {
    if (!streamId) {
      const id = nid('char');
      return {
        bubbles: [
          ...bubbles,
          { id, role: 'character', text: ev.text, streaming: true },
        ],
        streamId: id,
      };
    }
    const id = streamId;
    return {
      bubbles: bubbles.map((b) =>
        b.id === id && b.role === 'character'
          ? { ...b, text: b.text + ev.text, streaming: true }
          : b,
      ),
      streamId: id,
    };
  }

  if (ev.type === 'bubble_ar') {
    const text =
      (typeof ev.pt === 'string' && ev.pt) ||
      (typeof ev.tl === 'string' && ev.tl) ||
      '';
    const meaning = typeof ev.ar === 'string' ? ev.ar : undefined;
    if (streamId) {
      return {
        bubbles: bubbles.map((b) =>
          b.id === streamId && b.role === 'character'
            ? {
                ...b,
                text: text || b.text,
                meaning: meaning ?? b.meaning,
                streaming: false,
              }
            : b,
        ),
        streamId: null,
      };
    }
    if (text) {
      return {
        bubbles: [
          ...bubbles,
          {
            id: nid('char'),
            role: 'character',
            text,
            meaning,
            streaming: false,
          },
        ],
        streamId: null,
      };
    }
  }

  if (ev.type === 'coach' && typeof ev.eg === 'string' && ev.eg.trim()) {
    return {
      bubbles: [
        ...bubbles,
        { id: nid('coach'), role: 'coach', text: ev.eg },
      ],
      streamId,
    };
  }

  if (ev.type === 'done' && streamId) {
    return {
      bubbles: bubbles.map((b) =>
        b.id === streamId ? { ...b, streaming: false } : b,
      ),
      streamId: null,
    };
  }

  return state;
}

export async function streamConvoTurn(
  body: Record<string, unknown>,
  onEvent: (raw: unknown) => void,
): Promise<'ok' | 'error'> {
  const res = await apiFetch('/api/v2/convo/turn', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  if (!res.ok || !res.body) return 'error';
  for await (const raw of readNdjsonStream(res.body)) {
    onEvent(raw);
  }
  return 'ok';
}
