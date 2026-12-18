export class TTSNotConfiguredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TTSNotConfiguredError';
  }
}

export type TtsWordBoundary = {
  text: string;
  /** Offset from audio start in milliseconds. */
  offsetMs: number;
  durationMs: number;
  textOffset?: number;
};

export type TtsResult = {
  buffer: Buffer;
  contentType: string;
  /** Present when PT synthesis collected Azure WordBoundary events. */
  words?: TtsWordBoundary[];
};

const RUNPOD_URL = process.env.OMNITTS_TTS_URL!;
const RUNPOD_KEY = process.env.OMNITTS_TTS_API_KEY!;
const AZURE_KEY = process.env.AZURE_SPEECH_KEY;
const AZURE_REGION = process.env.AZURE_SPEECH_REGION;
const AZURE_PT_VOICE = process.env.AZURE_PT_VOICE || 'pt-PT-RaquelNeural';

function omniInput(text: string, speaker?: string) {
  // VoiceTut / OmniTTS RunPod handler schema:
  // { input: { input, speaker, language, num_step } }
  return {
    input: text,
    speaker:
      (speaker?.trim() || process.env.OMNITTS_TTS_SPEAKER || 'Sarah').trim(),
    language: process.env.OMNITTS_TTS_LANGUAGE || 'arz',
    num_step: Number(process.env.OMNITTS_TTS_NUM_STEP) || 16,
  };
}

/** Pinned after first successful playback: output.audio_base64 (WAV). */
function extractAudio(output: Record<string, unknown> | null | undefined): TtsResult {
  if (!output || typeof output.audio_base64 !== 'string') {
    throw new Error(
      `RunPod TTS: expected output.audio_base64, got keys: ${Object.keys(output ?? {}).join(', ')}`,
    );
  }
  const contentType =
    typeof output.content_type === 'string'
      ? output.content_type
      : 'audio/wav';
  return {
    buffer: Buffer.from(output.audio_base64, 'base64'),
    contentType,
  };
}

function unwrapOutput(
  output: Record<string, unknown> | Record<string, unknown>[] | undefined,
): Record<string, unknown> | undefined {
  if (!output) return undefined;
  return Array.isArray(output) ? output[0] : output;
}

async function speakArabicRunsync(
  text: string,
  speaker?: string,
): Promise<TtsResult> {
  const syncUrl = RUNPOD_URL.replace(/\/run$/, '/runsync');
  const res = await fetch(syncUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RUNPOD_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ input: omniInput(text, speaker) }),
  });

  const json = (await res.json()) as {
    status?: string;
    output?: Record<string, unknown> | Record<string, unknown>[];
    error?: string;
  };

  if (!res.ok) {
    throw new Error(`RunPod runsync HTTP ${res.status}: ${JSON.stringify(json)}`);
  }

  if (json.status === 'COMPLETED' || json.output) {
    return extractAudio(unwrapOutput(json.output));
  }

  if (json.status === 'FAILED') {
    throw new Error(`RunPod TTS runsync failed: ${JSON.stringify(json)}`);
  }

  throw new Error('RUNSYNC_FALLBACK');
}

async function speakArabicPoll(
  text: string,
  speaker?: string,
): Promise<TtsResult> {
  const submit = await fetch(RUNPOD_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RUNPOD_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ input: omniInput(text, speaker) }),
  }).then((r) => r.json() as Promise<{ id?: string; error?: string }>);

  const jobId = submit.id;
  if (!jobId) {
    throw new Error(`RunPod TTS submit failed: ${JSON.stringify(submit)}`);
  }

  const statusUrl = RUNPOD_URL.replace(/\/run$/, `/status/${jobId}`);

  for (let i = 0; i < 60; i++) {
    const status = await fetch(statusUrl, {
      headers: { Authorization: `Bearer ${RUNPOD_KEY}` },
    }).then(
      (r) =>
        r.json() as Promise<{
          status: string;
          output?: Record<string, unknown> | Record<string, unknown>[];
        }>,
    );

    if (status.status === 'COMPLETED') {
      return extractAudio(unwrapOutput(status.output));
    }
    if (status.status === 'FAILED') {
      throw new Error(`RunPod TTS job failed: ${JSON.stringify(status)}`);
    }
    await new Promise((res) => setTimeout(res, 500));
  }
  throw new Error('RunPod TTS job timed out');
}

export async function speakArabic(
  text: string,
  opts?: { speaker?: string },
): Promise<TtsResult> {
  if (!RUNPOD_URL || !RUNPOD_KEY) {
    throw new TTSNotConfiguredError('OMNITTS_TTS_URL / OMNITTS_TTS_API_KEY not set');
  }

  const speaker = opts?.speaker?.trim() || undefined;
  try {
    return await speakArabicRunsync(text, speaker);
  } catch (err) {
    if (err instanceof Error && err.message === 'RUNSYNC_FALLBACK') {
      return speakArabicPoll(text, speaker);
    }
    console.warn('[RunPod TTS] runsync failed, falling back to /run poll:', err);
    return speakArabicPoll(text, speaker);
  }
}

function escapeXml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Azure REST (no word boundaries) — used for lessons/cache and fallback. */
/** Azure REST can hang with no response; abort so story locks clear. */
const AZURE_TTS_TIMEOUT_MS = 20_000;

async function speakPortugueseRest(
  text: string,
  voice: string,
): Promise<TtsResult> {
  const ssml = `<speak version="1.0" xml:lang="pt-PT">
    <voice name="${escapeXml(voice)}">${escapeXml(text)}</voice>
  </speak>`;

  const res = await fetch(
    `https://${AZURE_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`,
    {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': AZURE_KEY!,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-16khz-64kbitrate-mono-mp3',
      },
      body: ssml,
      signal: AbortSignal.timeout(AZURE_TTS_TIMEOUT_MS),
    },
  );

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Azure TTS HTTP ${res.status}: ${body.slice(0, 200)}`);
  }

  return {
    buffer: Buffer.from(await res.arrayBuffer()),
    contentType: 'audio/mpeg',
  };
}

/**
 * Azure Speech SDK synthesis with WordBoundary events.
 * AudioOffset is in 100-ns ticks → ms = ticks / 10_000.
 */
async function speakPortugueseWithBoundaries(
  text: string,
  voice: string,
): Promise<TtsResult> {
  const sdk = await import('microsoft-cognitiveservices-speech-sdk');
  const speechConfig = sdk.SpeechConfig.fromSubscription(
    AZURE_KEY!,
    AZURE_REGION!,
  );
  speechConfig.speechSynthesisVoiceName = voice;
  speechConfig.speechSynthesisOutputFormat =
    sdk.SpeechSynthesisOutputFormat.Audio16Khz64KBitRateMonoMp3;

  const synthesizer = new sdk.SpeechSynthesizer(speechConfig, null as never);
  const words: TtsWordBoundary[] = [];

  synthesizer.wordBoundary = (_s, e) => {
    const offsetMs = e.audioOffset / 10_000;
    const durationMs = e.duration / 10_000;
    words.push({
      text: e.text,
      offsetMs,
      durationMs,
      textOffset: e.textOffset,
    });
  };

  const ssml = `<speak version="1.0" xml:lang="pt-PT">
    <voice name="${escapeXml(voice)}">${escapeXml(text)}</voice>
  </speak>`;

  try {
    const result = await new Promise<InstanceType<typeof sdk.SpeechSynthesisResult>>(
      (resolve, reject) => {
        synthesizer.speakSsmlAsync(
          ssml,
          (r) => resolve(r),
          (err) => reject(new Error(String(err))),
        );
      },
    );

    if (result.reason !== sdk.ResultReason.SynthesizingAudioCompleted) {
      const detail = sdk.CancellationDetails.fromResult(result);
      throw new Error(
        `Azure SDK TTS cancelled: ${detail.reason} ${detail.errorDetails ?? ''}`.trim(),
      );
    }

    const audioData = Buffer.from(result.audioData);
    if (!audioData.length) {
      throw new Error('Azure SDK TTS returned empty audio');
    }

    return {
      buffer: audioData,
      contentType: 'audio/mpeg',
      words,
    };
  } finally {
    synthesizer.close();
  }
}

export async function speakPortuguese(
  text: string,
  opts?: { voice?: string; timings?: boolean },
): Promise<TtsResult> {
  if (!AZURE_KEY || !AZURE_REGION) {
    throw new TTSNotConfiguredError(
      'AZURE_SPEECH_KEY / AZURE_SPEECH_REGION not configured — add them to .env.local to enable PT TTS',
    );
  }

  const voice = opts?.voice?.trim() || AZURE_PT_VOICE;

  if (opts?.timings) {
    try {
      return await speakPortugueseWithBoundaries(text, voice);
    } catch (err) {
      console.warn(
        '[Azure TTS] SDK WordBoundary failed, falling back to REST:',
        err,
      );
      return speakPortugueseRest(text, voice);
    }
  }

  return speakPortugueseRest(text, voice);
}

export async function speakSegment(seg: {
  lang: 'pt' | 'ar';
  text: string;
  voice?: string;
  /** OmniTTS speaker override (Arabic only). */
  speaker?: string;
  /** When true, PT synthesis includes Azure WordBoundary timings. */
  timings?: boolean;
}): Promise<TtsResult> {
  return seg.lang === 'ar'
    ? speakArabic(seg.text, { speaker: seg.speaker })
    : speakPortuguese(seg.text, {
        voice: seg.voice,
        timings: seg.timings,
      });
}
