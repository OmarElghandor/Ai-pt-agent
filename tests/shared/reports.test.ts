import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AiReplyReportRequestSchema } from '../../packages/shared/src/api/reports.ts';

describe('AiReplyReportRequestSchema', () => {
  it('accepts a B6 AI reply report', () => {
    const parsed = AiReplyReportRequestSchema.safeParse({
      kind: 'ai_reply',
      note: 'There’s a problem with this reply',
      message_text: 'Olá! Como estás?',
      surface: 'chat',
      session_id: 's1',
    });
    assert.ok(parsed.success);
  });

  it('rejects content-shaped bodies', () => {
    const parsed = AiReplyReportRequestSchema.safeParse({
      kind: 'content',
      note: 'x',
      message_text: 'y',
    });
    assert.equal(parsed.success, false);
  });
});
