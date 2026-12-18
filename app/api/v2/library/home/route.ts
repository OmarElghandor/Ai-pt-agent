import { NextResponse } from 'next/server';
import { requireV2User } from '@/lib/v2/auth/session';
import { isV2Enabled } from '@/lib/v2/flags';
import { loadLibraryHome } from '@/lib/v2/apiLoaders/libraryHome';

export const runtime = 'nodejs';

export async function GET() {
  if (!isV2Enabled()) {
    return NextResponse.json({ code: 'FORBIDDEN', error: 'forbidden' }, { status: 403 });
  }
  const auth = await requireV2User();
  if (auth.error) return auth.error;
  const payload = await loadLibraryHome(auth.user.id);
  return NextResponse.json(payload);
}
