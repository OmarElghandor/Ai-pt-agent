import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ChatStartResponseSchema,
  ConvoStartResponseSchema,
  SceneCatalogSchema,
  asChatStreamEvent,
  parseSseChunk,
} from '../../packages/shared/src/index.ts';

describe('parseSseChunk', () => {
  it('extracts data events and keeps a partial tail', () => {
    const { events, rest } = parseSseChunk(
      'data: {"type":"delta","text":"Olá"}\n\ndata: {"type":"sta',
    );
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], { type: 'delta', text: 'Olá' });
    assert.equal(rest, 'data: {"type":"sta');
  });

  it('asChatStreamEvent accepts done', () => {
    const ev = asChatStreamEvent({
      type: 'done',
      reply: 'Tudo bem?',
      session_id: 's1',
    });
    assert.ok(ev);
    assert.equal(ev?.type, 'done');
  });
});

describe('chat + roleplay schemas', () => {
  it('parses chat start', () => {
    const parsed = ChatStartResponseSchema.safeParse({
      session_id: 'abc',
      mode: 'free',
      messages: [{ role: 'assistant', text: 'Oi' }],
    });
    assert.ok(parsed.success);
  });

  it('parses scene catalog', () => {
    const parsed = SceneCatalogSchema.safeParse({
      target_lang: 'pt-PT',
      path: [
        {
          n: 1,
          id: 'cena-cafe',
          emoji: '☕',
          title_tl: 'Café',
          title_ar: 'مقهى',
          finished: false,
        },
      ],
      next: {
        n: 1,
        id: 'cena-cafe',
        emoji: '☕',
        title_tl: 'Café',
        title_ar: 'مقهى',
        finished: false,
      },
      past: [],
      path_finished: false,
    });
    assert.ok(parsed.success);
    assert.equal(parsed.data.next?.id, 'cena-cafe');
  });

  it('parses convo start scene mission', () => {
    const parsed = ConvoStartResponseSchema.safeParse({
      session_id: 'rp1',
      opening: { character: { tl: 'Bom dia!' } },
      scene_mission: {
        intro_eg: 'اطلب قهوة',
        goals: [{ id: 'order', label_eg: 'اطلب' }],
        done_ids: [],
      },
    });
    assert.ok(parsed.success);
  });
});
