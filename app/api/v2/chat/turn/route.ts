import { getCurrentV2User } from '@/lib/v2/auth/session';
import { isV2Enabled } from '@/lib/v2/flags';
import { mongoConfigured } from '@/lib/mongo';
import {
  appendChatMessages,
  buildLearnerLine,
  chatDailyCap,
  chatDayKey,
  countLearnerMessagesToday,
  dialectRegenNote,
  encodeChatSse,
  filterNonTeachReply,
  findNonEgyptianDialect,
  getChatSession,
  loadNourSystemPrompt,
  streamChatTurn,
  stripPtTransliteration,
  type ChatStreamEvent,
} from '@/lib/v2/chat';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * One streamed free-chat turn (SSE plain-text deltas).
 * Body: { session_id, text }
 */
export async function POST(req: Request) {
  if (!isV2Enabled()) {
    return Response.json({ error: 'v2 disabled' }, { status: 403 });
  }
  if (!mongoConfigured()) {
    return Response.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  const user = await getCurrentV2User();
  if (!user?.id) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    session_id?: string;
    text?: string;
    /** Non-prod acceptance only — force chat SKU. */
    chat_model?: string;
    /** Non-prod acceptance only — force teach SKU. */
    teach_model?: string;
  } | null;

  const sessionId = body?.session_id?.trim();
  const text = body?.text?.trim() ?? '';
  if (!sessionId) {
    return Response.json({ error: 'session_id required' }, { status: 400 });
  }
  if (!text) {
    return Response.json({ error: 'text required' }, { status: 400 });
  }

  const allowModelOverride = process.env.NODE_ENV !== 'production';
  const chatModelOverride = allowModelOverride
    ? body?.chat_model?.trim() || null
    : null;
  const teachModelOverride = allowModelOverride
    ? body?.teach_model?.trim() || null
    : null;

  const session = await getChatSession(sessionId, user.id);
  if (!session || session.status !== 'open') {
    return Response.json({ error: 'session not found' }, { status: 404 });
  }

  const dayKey = chatDayKey();
  const used = await countLearnerMessagesToday(user.id, dayKey);
  const cap = chatDailyCap();
  if (used >= cap) {
    return Response.json(
      { error: 'daily_cap', used, cap },
      { status: 429 },
    );
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: ChatStreamEvent) => {
        controller.enqueue(encoder.encode(encodeChatSse(event)));
      };
      try {
        const at = new Date().toISOString();
        const history = [
          ...session.messages,
          { role: 'user' as const, text, at },
        ];
        const [system, learnerLine] = await Promise.all([
          Promise.resolve(loadNourSystemPrompt()),
          buildLearnerLine(user),
        ]);

        const streamOpts = {
          system,
          learnerLine,
          messages: history,
          learnerText: text,
          chatModelOverride,
          teachModelOverride,
        };

        let { text: reply, metrics } = await streamChatTurn({
          ...streamOpts,
          onDelta: (chunk) => emit({ type: 'delta', text: chunk }),
        });

        // Strip Arabic-letter PT transliteration before save + final UI.
        let trimmed = stripPtTransliteration(reply).trim();
        if (!trimmed) {
          emit({ type: 'error', message: 'empty_reply' });
          controller.close();
          return;
        }

        // Dialect guard: regenerate once if non-Egyptian markers appear.
        const badDialect = findNonEgyptianDialect(trimmed);
        if (badDialect.length) {
          const regen = await streamChatTurn({
            ...streamOpts,
            system: `${system}\n\n${dialectRegenNote(badDialect)}`,
            // Do not stream regen deltas — done.reply replaces the bubble.
          });
          const regenTrimmed = stripPtTransliteration(regen.text).trim();
          if (regenTrimmed) {
            trimmed = regenTrimmed;
            metrics = {
              ...regen.metrics,
              // Keep first-attempt TTFT for UX; sum USD.
              ttft_ms: metrics.ttft_ms,
              usd_estimate:
                (metrics.usd_estimate ?? 0) + (regen.metrics.usd_estimate ?? 0),
            };
          }
        }

        // Non-teach: drop Egyptian lines that contain Portuguese (teacher inserts).
        trimmed = filterNonTeachReply(trimmed, metrics.teach === true);

        const replyAt = new Date().toISOString();
        await appendChatMessages({
          sessionId,
          userId: user.id,
          messages: [
            { role: 'user', text, at },
            { role: 'assistant', text: trimmed, at: replyAt },
          ],
          learnerDelta: 1,
        });

        emit({
          type: 'done',
          reply: trimmed,
          metrics,
          session_id: sessionId,
        });
      } catch (err) {
        console.error('[api/v2/chat/turn]', err);
        emit({
          type: 'error',
          message: err instanceof Error ? err.message : 'turn failed',
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
    },
  });
}
