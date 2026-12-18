import { NextResponse } from 'next/server';
import { requireV2User } from '@/lib/v2/auth/session';
import { isV2Enabled } from '@/lib/v2/flags';
import { loadLibraryEpisode } from '@/lib/v2/apiLoaders/libraryEpisode';

export const runtime = 'nodejs';

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ slug: string }> },
) {
  if (!isV2Enabled()) {
    return NextResponse.json({ code: 'FORBIDDEN', error: 'forbidden' }, { status: 403 });
  }
  const auth = await requireV2User();
  if (auth.error) return auth.error;

  const { slug } = await ctx.params;
  if (!slug?.trim()) {
    return NextResponse.json(
      { code: 'VALIDATION_FAILED', error: 'slug required' },
      { status: 400 },
    );
  }

  const payload = await loadLibraryEpisode(slug);
  if (payload.kind === 'not_found') {
    return NextResponse.json(
      { code: 'NOT_FOUND', error: 'not found' },
      { status: 404 },
    );
  }
  return NextResponse.json(payload);
}
