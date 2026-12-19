import { NextResponse } from 'next/server';
import { getCurrentV2User } from '@/lib/v2/auth/session';
import { aiConsentMissingResponse } from '@/lib/v2/auth/aiConsent';
import { isV2Enabled } from '@/lib/v2/flags';
import { translatePtToAr } from '@/lib/v2/chat/translate';
import { guardPaidCall, recordUsageSuccess } from '@/lib/v2/usage/counters';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  if (!isV2Enabled()) {
    return NextResponse.json({ error: 'v2 disabled' }, { status: 403 });
  }
  const user = await getCurrentV2User();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const consentBlock = aiConsentMissingResponse(user);
  if (consentBlock) return consentBlock;
  const usageGate = await guardPaidCall(user, req, 'explain_answers');
  if (usageGate.blocked) return usageGate.blocked;

  const body = (await req.json().catch(() => null)) as {
    text?: string;
    context?: string;
  } | null;
  const text = body?.text?.trim() ?? '';
  if (!text) {
    return NextResponse.json({ error: 'text required' }, { status: 400 });
  }
  const context = body?.context?.trim() || undefined;

  try {
    const ar = await translatePtToAr(text, { context });
    await recordUsageSuccess(usageGate.user, 'explain_answers');
    return NextResponse.json({ ar });
  } catch (err) {
    console.error('[api/v2/chat/translate]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'translate failed' },
      { status: 500 },
    );
  }
}
