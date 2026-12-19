import { NextResponse } from 'next/server';
import { isV2Enabled } from '@/lib/v2/flags';
import {
  entitlementPatchFromRevenueCat,
  upsertEntitlementPatch,
  type RevenueCatWebhookEvent,
} from '@/lib/v2/entitlements';

export const runtime = 'nodejs';

/**
 * RevenueCat server webhook → v2_entitlements (20 §6 / B3).
 * Configure Authorization header in RevenueCat dashboard to match
 * `REVENUECAT_WEBHOOK_SECRET` (Bearer token).
 */
export async function POST(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }

  const secret = process.env.REVENUECAT_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const auth = req.headers.get('authorization') ?? '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  // Also accept raw secret in Authorization for RC "authorization header" field.
  if (bearer !== secret && auth !== secret) {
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
