import { NextResponse } from 'next/server';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { isV2Enabled } from '@/lib/v2/flags';
import { mongoConfigured } from '@/lib/mongo';
import { getEntitlementForUser } from '@/lib/v2/entitlements';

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
