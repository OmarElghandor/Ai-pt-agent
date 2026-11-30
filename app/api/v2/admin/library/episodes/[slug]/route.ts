import { NextResponse } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { getEpisodeWithBrief } from '@/lib/v2/library/listEpisodes';
import { V2LibraryEpisodeModel } from '@/lib/v2/mongo/libraryModels';
import {
  LIBRARY_LANG,
  layoutFromFormat,
  type LibraryFormat,
} from '@/lib/v2/library/types';
import { getCurrentV2User } from '@/lib/v2/auth/session';

export const runtime = 'nodejs';

export async function GET(
  req: Request,
  ctx: { params: Promise<{ slug: string }> },
) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  const { slug } = await ctx.params;
  const v = Number(new URL(req.url).searchParams.get('version'));
  const found = await getEpisodeWithBrief(slug, {
    version: Number.isInteger(v) && v > 0 ? v : undefined,
  });
  if (!found) return NextResponse.json({ error: 'not found' }, { status: 404 });
  return NextResponse.json({
    episode: found.episode ? JSON.parse(JSON.stringify(found.episode)) : null,
    brief: found.brief ? JSON.parse(JSON.stringify(found.brief)) : null,
  });
}

/** Patch stage-player fields (14f LS5): hook_line, format, cast accents. */
export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ slug: string }> },
) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  const { slug } = await ctx.params;
  const body = (await req.json()) as {
    hook_line?: number | null;
    format?: LibraryFormat;
    cast?: unknown[];
  };
  await connectMongo();
  const episode = await V2LibraryEpisodeModel()
    .findOne({ target_lang: LIBRARY_LANG, slug })
    .sort({ version: -1 });
  if (!episode) {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }
  if (typeof body.hook_line === 'number') {
    episode.set('hook_line', body.hook_line);
  } else if (body.hook_line === null) {
    episode.set('hook_line', undefined);
  }
  if (body.format) {
    episode.set('format', body.format);
    episode.set('layout', layoutFromFormat(body.format));
  }
  if (Array.isArray(body.cast)) {
    episode.cast = body.cast;
    episode.markModified('cast');
  }
  const user = await getCurrentV2User();
  const audit = Array.isArray(episode.audit) ? [...episode.audit] : [];
  audit.push({
    action: 'episode_patch_stage_fields',
    by: user?.email ?? undefined,
    at: new Date(),
  });
  episode.audit = audit;
  episode.markModified('audit');
  await episode.save();
  return NextResponse.json({
    ok: true,
    hook_line: (episode as { hook_line?: number }).hook_line ?? null,
    format: (episode as { format?: string }).format ?? null,
    layout: (episode as { layout?: string }).layout ?? null,
  });
}
