import { NextResponse } from 'next/server';
import { isV2Enabled } from '@/lib/v2/flags';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import {
  grantWebEntitlement,
  matchesAuthSecret,
} from '@/lib/v2/entitlements';

export const runtime = 'nodejs';

/**
 * POST /api/v2/admin/entitlements/[userId] — manual web / promo grant (InstaPay etc.).
 * Auth: either a valid constant-time `Authorization: Bearer ${V2_ENTITLEMENTS_GRANT_SECRET}`
 * OR a server-checked admin session. An invalid Authorization header fails closed with 403.
 */
export async function POST(
  req: Request,
  ctx: { params: Promise<{ userId: string }> },
) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }

  const authHeader = req.headers.get('authorization');
  if (authHeader && authHeader.trim()) {
    if (
      !matchesAuthSecret(authHeader, process.env.V2_ENTITLEMENTS_GRANT_SECRET)
    ) {
      return NextResponse.json({ error: 'forbidden' }, { status: 403 });
    }
  } else {
    const denied = await denyUnlessV2Admin();
    if (denied) return denied;
  }

  const { userId: rawUserId } = await ctx.params;
  const userId = rawUserId?.trim();
  if (!userId) {
    return NextResponse.json({ error: 'user_id required' }, { status: 400 });
  }

  const body = (await req.json().catch(() => null)) as {
    months?: number;
    product_id?: string;
    expires_at?: string;
    source?: 'web' | 'promo';
  } | null;

  let expiresAt: Date;
  if (body?.expires_at) {
    expiresAt = new Date(body.expires_at);
    if (Number.isNaN(expiresAt.getTime())) {
      return NextResponse.json({ error: 'bad expires_at' }, { status: 400 });
    }
  } else {
    const months = Math.max(1, Math.min(24, Number(body?.months) || 6));
    expiresAt = new Date();
    expiresAt.setMonth(expiresAt.getMonth() + months);
  }

  const source = body?.source === 'promo' ? 'promo' : 'web';
  const view = await grantWebEntitlement({
    userId,
    productId: body?.product_id,
    expiresAt,
    source,
  });
  return NextResponse.json(view);
}
