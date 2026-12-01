import { NextResponse } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { mongoConfigured } from '@/lib/mongo';
import { saveBriefFromEditor } from '@/lib/v2/library/brief';
import {
  runLessonJob,
  startLessonGenerate,
} from '@/lib/v2/library/lessonGenerate';
import { libraryErrorResponse } from '@/lib/v2/library/routeErrors';
import { jobView } from '@/lib/v2/library/jobs';

export const runtime = 'nodejs';

export async function POST(
  req: Request,
  ctx: { params: Promise<{ slug: string }> },
) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  let body: {
    editor?: unknown;
    confirm_rescript?: unknown;
  } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    /* empty body ok */
  }
  const { slug } = await ctx.params;
  const user = await getCurrentV2User();
  try {
    if (body.editor != null) {
      await saveBriefFromEditor(slug, body.editor, {
        by: user?.email || undefined,
      });
    }
    const started = await startLessonGenerate(slug, {
      confirm_rescript: body.confirm_rescript === true,
      by: user?.email || undefined,
    });
    if (!started.ok) {
      if ('need_confirm' in started && started.need_confirm) {
        return NextResponse.json(
          {
            need_confirm: true,
            message: started.message,
            brief_hash: started.brief_hash,
          },
          { status: 409 },
        );
      }
      if ('noop' in started && started.noop) {
        return NextResponse.json({ noop: true, message: started.message });
      }
      if ('conflict' in started && started.conflict) {
        return NextResponse.json(
          { error: 'شغل شغال دلوقتي', job: jobView(started.job) },
          { status: 409 },
        );
      }
      return NextResponse.json({ error: 'could not start' }, { status: 400 });
    }
    // Fire-and-forget background chain.
    void runLessonJob(started.job.id, slug, {
      by: user?.email || undefined,
      plan: started.plan.action === 'audio_only' ? 'audio_only' : 'full',
      brief_hash: started.plan.brief_hash,
    });
    return NextResponse.json({
      job: jobView(started.job),
      plan: started.plan.action,
    });
  } catch (e) {
    return libraryErrorResponse(e);
  }
}
