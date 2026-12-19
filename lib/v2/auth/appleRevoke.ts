/**
 * Sign in with Apple token revoke on account deletion (App Store 5.1.1(v)).
 * Reads tokens from v2_auth_accounts before those rows are deleted.
 */

import type { Db } from 'mongodb';

type AppleAccountRow = {
  refreshToken?: string | null;
  accessToken?: string | null;
  refresh_token?: string | null;
  access_token?: string | null;
};

function tokenFrom(row: AppleAccountRow): {
  token: string;
  hint: 'refresh_token' | 'access_token';
} | null {
  const refresh = (row.refreshToken ?? row.refresh_token ?? '').trim();
  if (refresh) return { token: refresh, hint: 'refresh_token' };
  const access = (row.accessToken ?? row.access_token ?? '').trim();
  if (access) return { token: access, hint: 'access_token' };
  return null;
}

export async function revokeAppleTokensForUser(
  db: Db,
  userId: string,
): Promise<{ revoked: number; skipped: boolean }> {
  const clientId = (process.env.APPLE_CLIENT_ID ?? '').trim();
  const clientSecret = (process.env.APPLE_CLIENT_SECRET ?? '').trim();
  if (!clientId || !clientSecret) return { revoked: 0, skipped: true };

  const rows = (await db
    .collection('v2_auth_accounts')
    .find({ userId, providerId: 'apple' })
    .toArray()) as AppleAccountRow[];

  let revoked = 0;
  for (const row of rows) {
    const hit = tokenFrom(row);
    if (!hit) continue;
    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      token: hit.token,
      token_type_hint: hit.hint,
    });
    const res = await fetch('https://appleid.apple.com/auth/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (res.ok) revoked += 1;
  }
  return { revoked, skipped: false };
}

/** Exchange a native Sign in with Apple authorization code for tokens. */
export async function exchangeAppleAuthorizationCode(
  code: string,
): Promise<{ refresh_token?: string; access_token?: string } | null> {
  const clientId =
    (process.env.APPLE_APP_BUNDLE_IDENTIFIER ?? '').trim() ||
    (process.env.APPLE_CLIENT_ID ?? '').trim();
  const clientSecret = (process.env.APPLE_CLIENT_SECRET ?? '').trim();
  if (!clientId || !clientSecret || !code.trim()) return null;

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code: code.trim(),
    grant_type: 'authorization_code',
  });
  const res = await fetch('https://appleid.apple.com/auth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    refresh_token?: string;
    access_token?: string;
  };
  return json;
}
