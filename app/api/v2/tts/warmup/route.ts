import { NextResponse } from 'next/server';
import { getCurrentV2UserId } from '@/lib/v2/auth/session';
import { warmUpArabicTts } from '@/lib/v2/tts/warmup';

export const runtime = 'nodejs';

/**
 * POST — fire-and-forget wake-up for the OmniTTS serverless worker.
 * Called when a talk / role-play screen opens so the first Arabic line
 * doesn't pay the full cold start.
 */
export async function POST() {
  const userId = await getCurrentV2UserId();
  if (!userId) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const result = await warmUpArabicTts();
  if (result.status === 'failed') {
    console.warn('[tts/warmup] failed:', result.error);
  }
  return NextResponse.json(result, { status: 202 });
}
