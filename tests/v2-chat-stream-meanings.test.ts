import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createMeaningStreamer } from '../lib/v2/chat/streamMeanings';

describe('createMeaningStreamer', () => {
  it('stop prevents further enqueue and flush settles', async () => {
    const events: unknown[] = [];
    const s = createMeaningStreamer((e) => events.push(e));
    s.stop();
    s.onDelta('<pt>Oi</pt>\n');
    s.enqueueReply('<pt>Oi</pt>');
    await s.flush();
    assert.equal(events.length, 0);
  });
});
