import { NextResponse, after } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { mongoConfigured } from '@/lib/mongo';
import { drainDeckImageJobs } from '@/lib/v2/generation/drainImages';
import { libraryErrorResponse } from '@/lib/v2/library/routeErrors';
import {
  enqueueLibraryEpisodeImages,
  getEpisodeImages,
  saveEpisodeTopicPrompt,
  setEpisodeImage,
} from '@/lib/v2/library/images';
import { cloudinaryConfigured } from '@/lib/v2/images/storage';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ slug: string }> },
) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  try {
    const { slug } = await ctx.params;
    return NextResponse.json(await getEpisodeImages(slug));
  } catch (e) {
    return libraryErrorResponse(e);
  }
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ slug: string }> },
) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  try {
    const { slug } = await ctx.params;
    const body = (await req.json().catch(() => ({}))) as {
      action?: 'generate' | 'set' | 'save_prompt';
      prompt?: string;
      force?: boolean;
      key?: string;
      url?: string;
      spec?: string;
      /** @deprecated stub path removed — use action: 'generate' */
      generate?: boolean;
    };

    if (body.action === 'save_prompt') {
      if (!body.prompt?.trim()) {
        return NextResponse.json({ error: 'prompt required' }, { status: 400 });
      }
      return NextResponse.json(
        await saveEpisodeTopicPrompt(slug, body.prompt),
      );
    }

    if (body.action === 'generate' || body.generate === true) {
      const enqueued = await enqueueLibraryEpisodeImages(slug, {
        prompt: body.prompt,
        force: body.force === true,
      });
      if (enqueued.jobIds.length > 0) {
        const workerId = `admin-library-img-${slug}-${Date.now().toString(36)}`;
        // `after()` keeps the drain alive on Vercel after the response (void does not).
        after(async () => {
          try {
            const n = await drainDeckImageJobs({ workerId });
            console.info(
              '[v2-admin library images] drain done',
              slug,
              `processed=${n}`,
            );
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            console.error('[v2-admin library images] drain failed', slug, msg);
          }
        });
      }
      const view = await getEpisodeImages(slug);
      return NextResponse.json({
        ...enqueued,
        ...view,
        queued: true,
        started: enqueued.jobIds.length > 0,
        ok: true,
        storage: cloudinaryConfigured() ? 'cloudinary' : 'local',
      });
    }

    if (!body.key) {
      return NextResponse.json({ error: 'key required' }, { status: 400 });
    }
    await setEpisodeImage(slug, body.key, {
      url: body.url,
      status: body.url ? 'ready' : undefined,
      spec: body.spec,
    });
    return NextResponse.json({ ok: true, ...(await getEpisodeImages(slug)) });
  } catch (e) {
    return libraryErrorResponse(e);
  }
}
