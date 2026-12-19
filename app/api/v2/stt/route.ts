import { NextResponse } from 'next/server';
import { requireV2User } from '@/lib/v2/auth/session';

export const runtime = 'nodejs';
export const maxDuration = 60;

const MAX_BYTES = 25 * 1024 * 1024;

/**
 * Mobile-facing STT (B4). Accepts webm/opus and m4a/AAC.
 * Legacy `/api/stt` remains for the PWA until it is switched over.
 */
export async function POST(req: Request) {
  const auth = await requireV2User();
  if (auth.error) return auth.error;
  const { aiConsentMissingResponse } = await import('@/lib/v2/auth/aiConsent');
  const consentBlock = aiConsentMissingResponse(auth.user);
  if (consentBlock) return consentBlock;
  const { guardPaidCall, recordUsageSuccess } = await import(
    '@/lib/v2/usage/counters'
  );
  const usageGate = await guardPaidCall(auth.user, req, 'mic_answers');
  if (usageGate.blocked) return usageGate.blocked;

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { code: 'STT_FAILED', error: 'OPENAI_API_KEY not configured' },
      { status: 503 },
    );
  }

  try {
    const form = await req.formData();
    const file = form.get('file');

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { code: 'VALIDATION_FAILED', error: 'file is required' },
        { status: 400 },
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { code: 'VALIDATION_FAILED', error: 'empty audio' },
        { status: 400 },
      );
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { code: 'VALIDATION_FAILED', error: 'audio too large' },
        { status: 413 },
      );
    }

    const name = (file.name || '').toLowerCase();
    const type = (file.type || '').toLowerCase();
    const isM4a =
      name.endsWith('.m4a') ||
      name.endsWith('.aac') ||
      name.endsWith('.mp4') ||
      type.includes('mp4') ||
      type.includes('aac') ||
      type.includes('m4a');
    const filename = file.name?.trim()
      ? file.name
      : isM4a
        ? 'speech.m4a'
        : 'speech.webm';

    const upstream = new FormData();
    upstream.append('file', file, filename);
    upstream.append('model', process.env.WHISPER_MODEL || 'whisper-1');

    const langRaw = form.get('language');
    if (typeof langRaw === 'string' && langRaw.trim()) {
      const lang = langRaw.trim().toLowerCase();
      const whisperLang = lang.startsWith('pt')
        ? 'pt'
        : lang.startsWith('ar')
          ? 'ar'
          : lang.startsWith('en')
            ? 'en'
            : lang.startsWith('de')
              ? 'de'
              : lang.slice(0, 2);
      upstream.append('language', whisperLang);
    }

    const promptRaw = form.get('prompt');
    if (typeof promptRaw === 'string' && promptRaw.trim()) {
      upstream.append('prompt', promptRaw.trim().slice(0, 800));
    }

    const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: upstream,
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('[v2/stt] Whisper error:', res.status, errText.slice(0, 300));
      return NextResponse.json(
        { code: 'STT_FAILED', error: 'Whisper transcription failed' },
        { status: 502 },
      );
    }

    const data = (await res.json()) as { text?: string };
    await recordUsageSuccess(usageGate.user, 'mic_answers');
    return NextResponse.json({ text: data.text?.trim() ?? '' });
  } catch (err) {
    console.error('[v2/stt]', err);
    return NextResponse.json(
      {
        code: 'STT_FAILED',
        error: err instanceof Error ? err.message : 'STT failed',
      },
      { status: 500 },
    );
  }
}
