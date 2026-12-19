import { NextResponse } from 'next/server';
import { requireV2User } from '@/lib/v2/auth/session';
import { getAuthDb } from '@/lib/v2/auth/getAuthDb';
import { exchangeAppleAuthorizationCode } from '@/lib/v2/auth/appleRevoke';
import { isV2Enabled } from '@/lib/v2/flags';

export const runtime = 'nodejs';

/** Store Apple refresh/access tokens after native Sign in with Apple. */
export async function POST(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }
  const result = await requireV2User();
  if (result.error) return result.error;

  const body = (await req.json().catch(() => null)) as {
    authorization_code?: string;
  } | null;
  const code = body?.authorization_code?.trim() ?? '';
  if (!code) {
    return NextResponse.json({ error: 'authorization_code required' }, { status: 400 });
  }

  const tokens = await exchangeAppleAuthorizationCode(code);
  if (!tokens?.refresh_token && !tokens?.access_token) {
    return NextResponse.json({ error: 'apple token exchange failed' }, { status: 502 });
  }

  const db = await getAuthDb();
  await db.collection('v2_auth_accounts').updateMany(
    { userId: result.user.id, providerId: 'apple' },
    {
      $set: {
        ...(tokens.refresh_token ? { refreshToken: tokens.refresh_token } : {}),
        ...(tokens.access_token ? { accessToken: tokens.access_token } : {}),
      },
    },
  );

  return NextResponse.json({ ok: true });
}
