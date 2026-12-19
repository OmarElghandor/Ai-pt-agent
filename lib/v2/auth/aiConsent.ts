import { NextResponse } from 'next/server';
import type { V2User } from './types';

export function aiConsentMissingResponse(user: V2User): NextResponse | null {
  if (user.ai_consent_at) return null;
  return NextResponse.json(
    { code: 'FORBIDDEN', error: 'ai_consent_required' },
    { status: 403 },
  );
}
