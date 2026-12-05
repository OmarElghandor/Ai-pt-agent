import { NextResponse } from 'next/server';
import { readCachedAudio } from '@/lib/audioCache';
import { refreshMongoCatalogue } from '@/lib/lessons/catalogue';
import { findRemoteAudioUrl } from '@/lib/remoteAudio';
import {
  speakSegment,
  TTSNotConfiguredError,
  type TtsResult,
} from '@/lib/tts';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const { lang, text, voice, speaker, timings } = (await req.json()) as {
      lang?: 'pt' | 'ar';
      text?: string;
      voice?: string;
      /** OmniTTS speaker override (ar only), e.g. Nour = Sarah. */
      speaker?: string;
      /** When true, return JSON with audio base64 + word timings (PT WordBoundary). */
      timings?: boolean;
    };

    if (!lang || !text?.trim()) {
      return NextResponse.json(
        { error: 'lang and text are required' },
        { status: 400 },
      );
    }

    if (lang !== 'pt' && lang !== 'ar') {
      return NextResponse.json({ error: 'lang must be pt or ar' }, { status: 400 });
    }

    const trimmed = text.trim();
    const voiceOpt = typeof voice === 'string' && voice.trim() ? voice.trim() : undefined;
    const speakerOpt =
      typeof speaker === 'string' && speaker.trim() ? speaker.trim() : undefined;
    const wantTimings = Boolean(timings);
    await refreshMongoCatalogue().catch(() => 0);

    // Character-specific voices / speakers / timings skip the shared catalogue.
    if (!voiceOpt && !speakerOpt && !wantTimings) {
      const remoteUrl = findRemoteAudioUrl(lang, trimmed);
      if (remoteUrl) {
        const remote = await fetch(remoteUrl);
        if (remote.ok) {
          const buffer = Buffer.from(await remote.arrayBuffer());
          const contentType = remote.headers.get('content-type') || 'audio/mpeg';
          return new Response(new Uint8Array(buffer), {
            status: 200,
            headers: {
              'Content-Type': contentType,
              'Cache-Control': 'no-store',
            },
          });
        }
      }
    }

    const cached =
      voiceOpt || speakerOpt || wantTimings
        ? null
        : readCachedAudio(lang, trimmed);
    const result: TtsResult = cached
      ? cached
      : await speakSegment({
          lang,
          text: trimmed,
          ...(voiceOpt ? { voice: voiceOpt } : {}),
          ...(speakerOpt ? { speaker: speakerOpt } : {}),
          ...(wantTimings && lang === 'pt' ? { timings: true } : {}),
        });
    const { buffer, contentType, words } = result;

    if (wantTimings) {
      return NextResponse.json(
        {
          audio: buffer.toString('base64'),
          contentType,
          words: words ?? [],
        },
        {
          status: 200,
          headers: { 'Cache-Control': 'no-store' },
        },
      );
    }

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    if (err instanceof TTSNotConfiguredError) {
      return NextResponse.json(
        { error: err.message, code: 'TTS_NOT_CONFIGURED' },
        { status: 503 },
      );
    }
    console.error('[api/tts]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'TTS failed' },
      { status: 500 },
    );
  }
}
