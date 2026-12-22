import { NextResponse } from 'next/server';
import { isV2Enabled } from '@/lib/v2/flags';
import {
  entitlementPatchFromRevenueCat,
  matchesAuthSecret,
  upsertEntitlementPatch,
  type RevenueCatWebhookEvent,
} from '@/lib/v2/entitlements';

export const runtime = 'nodejs';

/**
 * RevenueCat server webhook → v2_entitlements (20 §6 / B3 / 26-paywall §4).
 * Configure Authorization header in RevenueCat dashboard to match
 * `REVENUECAT_WEBHOOK_SECRET` (Bearer token or raw header value).
 */
export async function POST(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }

  if (
    !matchesAuthSecret(
      req.headers.get('authorization'),
      process.env.REVENUECAT_WEBHOOK_SECRET,
    )
  ) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    api_version?: string;
    event?: RevenueCatWebhookEvent;
  } | null;

  const event = body?.event;
  if (!event || typeof event !== 'object') {
    return NextResponse.json({ error: 'event required' }, { status: 400 });
  }

  if (String(event.type ?? '').toUpperCase() === 'TEST') {
    return NextResponse.json({ ok: true, skipped: 'test' });
  }

  const patch = entitlementPatchFromRevenueCat(event);
  if (!patch) {
    return NextResponse.json({ ok: true, skipped: 'no_app_user_id' });
  }

  await upsertEntitlementPatch(patch);
  return NextResponse.json({
    ok: true,
    user_id: patch.user_id,
    status: patch.status,
  });
}
