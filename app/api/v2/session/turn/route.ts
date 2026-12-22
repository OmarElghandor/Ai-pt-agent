import { NextResponse } from 'next/server';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { isV2Enabled } from '@/lib/v2/flags';
import { mongoConfigured } from '@/lib/mongo';
import { runNourTurn } from '@/lib/v2/session/orchestrator';

export const runtime = 'nodejs';
export const maxDuration = 60;

function encodeSessionSse(event: unknown): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

export async function POST(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }
  if (!mongoConfigured() && process.env.V2_SESSION_MEMORY_STORE !== '1') {
    return NextResponse.json({ error: 'mongo missing' }, { status: 503 });
  }
  const user = await getCurrentV2User();
  if (!user?.id) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as {
    session_id?: string;
    text?: string;
    chat_model?: string;
    teach_model?: string;
    director_model?: string;
    director_skip?: boolean;
  } | null;
  const sessionId = body?.session_id?.trim();
  const text = body?.text?.trim() ?? '';
  if (!sessionId || !text) {
    return NextResponse.json(
      { error: 'session_id and text required' },
      { status: 400 },
    );
  }

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();
      const emit = (event: unknown) => {
        controller.enqueue(encoder.encode(encodeSessionSse(event)));
      };
      try {
        const result = await runNourTurn({
          user,
          sessionId,
          text,
          chatModel:
            process.env.NODE_ENV === 'production'
              ? null
              : body?.chat_model ?? null,
          teachModel:
            process.env.NODE_ENV === 'production'
              ? null
              : body?.teach_model ?? null,
          directorModel:
            process.env.NODE_ENV === 'production'
              ? null
              : body?.director_model ?? null,
          directorSkip:
            process.env.NODE_ENV === 'production'
              ? null
              : typeof body?.director_skip === 'boolean'
                ? body.director_skip
                : null,
          onDelta: (chunk) => emit({ type: 'delta', text: chunk }),
        });
        const lastUser = [...result.session.messages]
          .reverse()
          .find((message) => message.role === 'user');
        emit({
          type: 'done',
          reply: result.reply,
          translation_ar: result.translation_ar,
          metrics: result.metrics,
          session_id: result.session.id,
          status: result.session.status,
          cards: result.session.messages.at(-1)?.cards ?? [],
          correction: lastUser?.correction ?? null,
          drops: result.session.messages.at(-1)?.drops ?? [],
          end_summary: result.session.end_summary,
        });
      } catch (err) {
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
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache',
    },
  });
}
