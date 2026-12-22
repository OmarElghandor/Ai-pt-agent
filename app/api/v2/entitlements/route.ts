import { NextResponse } from 'next/server';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { isV2Enabled } from '@/lib/v2/flags';
import { mongoConfigured } from '@/lib/mongo';
import {
  getEntitlementForUser,
  grantWebEntitlement,
} from '@/lib/v2/entitlements';

export const runtime = 'nodejs';

/** GET — current user's entitlement (paywall source of truth). */
export async function GET() {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }
  const user = await getCurrentV2User();
  if (!user?.id) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  if (!mongoConfigured()) {
    return NextResponse.json({
      tier: 'subscriber',
      active: false,
      status: 'none',
      period_type: null,
      platform: 'unknown',
      product_id: null,
      expires_at: null,
      will_renew: false,
      billing_issue: false,
      paywall_visible: false,
    });
  }
  const view = await getEntitlementForUser(user.id, { userEmail: user.email });
  return NextResponse.json(view);
}

/**
 * POST — web / promo grant (InstaPay etc.).
 * Auth: `Authorization: Bearer ${V2_ENTITLEMENTS_GRANT_SECRET}` OR session admin later.
 * Body: { user_id?, months?: number, product_id?, expires_at? }
 * When called with a learner session and no secret, grants are refused (use webhook / admin).
 */
export async function POST(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }
  const secret = process.env.V2_ENTITLEMENTS_GRANT_SECRET?.trim();
  const auth = req.headers.get('authorization') ?? '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!secret || bearer !== secret) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as {
    user_id?: string;
    months?: number;
    product_id?: string;
    expires_at?: string;
  } | null;

  const userId = body?.user_id?.trim();
  if (!userId) {
    return NextResponse.json({ error: 'user_id required' }, { status: 400 });
  }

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

  const view = await grantWebEntitlement({
    userId,
    productId: body?.product_id,
    expiresAt,
    source: 'web',
  });
  return NextResponse.json(view);
}
