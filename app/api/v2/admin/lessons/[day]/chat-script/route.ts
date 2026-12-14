import { NextResponse } from 'next/server';
import { z } from 'zod';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { enqueueChatScriptRegen } from '@/lib/v2/generation/lesson/graph';
import {
  getLatestLesson,
  updateDraft,
} from '@/lib/v2/generation/lesson/save';
import type { ChatScript, ChatScriptLine } from '@/lib/v2/lessonChat';
import { connectMongo, mongoConfigured } from '@/lib/mongo';

export const runtime = 'nodejs';

const LineSchema = z.object({
  type: z.string().min(1),
  eg: z.string().min(1),
  audio_url: z.string().url().optional(),
  why: z.string().optional(),
});

const BodySchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('upsert'),
    key: z.string().min(1),
    line: LineSchema,
  }),
  z.object({
    action: z.literal('remove'),
    key: z.string().min(1),
  }),
  z.object({
    action: z.literal('regenerate'),
  }),
]);

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ day: string }> },
) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'mongo' }, { status: 503 });
  }
  const { day: raw } = await ctx.params;
  const day = Number(raw);
  if (!Number.isInteger(day) || day < 1) {
    return NextResponse.json({ error: 'bad day' }, { status: 400 });
  }
  await connectMongo();
  const lesson = await getLatestLesson(day);
  if (!lesson) return NextResponse.json({ error: 'missing' }, { status: 404 });
  const script = (lesson.data as { chat_script?: ChatScript }).chat_script ?? {};
  return NextResponse.json({
    day,
    version: lesson.version,
    status: lesson.status,
    chat_script: script,
    meta: (lesson.meta as { chat_script?: unknown } | undefined)?.chat_script,
  });
}

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ day: string }> },
) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'mongo' }, { status: 503 });
  }
  const { day: raw } = await ctx.params;
  const day = Number(raw);
  if (!Number.isInteger(day) || day < 1) {
    return NextResponse.json({ error: 'bad day' }, { status: 400 });
  }
  const parsed = BodySchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten() },
      { status: 400 },
    );
  }
  await connectMongo();
  const lesson = await getLatestLesson(day);
  if (!lesson) return NextResponse.json({ error: 'missing' }, { status: 404 });

  if (parsed.data.action === 'regenerate') {
    const { jobId } = await enqueueChatScriptRegen({
      day,
      targetLang: lesson.target_lang,
      version: lesson.version,
    });
    return NextResponse.json({ ok: true, jobId });
  }

  const pack = lesson.data;
  const script: ChatScript = {
    ...((pack as { chat_script?: ChatScript }).chat_script ?? {}),
  };

  if (parsed.data.action === 'remove') {
    script[parsed.data.key] = null;
  } else {
    script[parsed.data.key] = parsed.data.line as ChatScriptLine;
  }

  await updateDraft({
    day,
    targetLang: lesson.target_lang,
    version: lesson.version,
    pack: { ...pack, chat_script: script },
    mergeMeta: true,
  });

  return NextResponse.json({ ok: true, chat_script: script });
}
