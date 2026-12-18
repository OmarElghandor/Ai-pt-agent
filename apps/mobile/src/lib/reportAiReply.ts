import { apiFetch } from './api';

export async function reportAiReply(opts: {
  messageText: string;
  surface: 'chat' | 'roleplay' | 'lesson' | 'practice' | 'other';
  sessionId?: string;
  note?: string;
}): Promise<boolean> {
  const res = await apiFetch('/api/v2/reports', {
    method: 'POST',
    body: JSON.stringify({
      kind: 'ai_reply',
      note: opts.note?.trim() || 'report_reply',
      message_text: opts.messageText.slice(0, 4000),
      surface: opts.surface,
      session_id: opts.sessionId,
    }),
  });
  return res.ok;
}
