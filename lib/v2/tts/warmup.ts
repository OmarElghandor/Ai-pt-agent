/**
 * Wake the OmniTTS RunPod serverless worker before the learner needs audio.
 *
 * Submits a tiny async job (`/run`) and returns immediately — we never wait
 * for the result. Its only purpose is to make RunPod start (or resume via
 * FlashBoot) a worker while the learner is still reading / thinking.
 *
 * Throttled per server instance: while the worker is likely still warm
 * (idle timeout on the endpoint is ~45–60 s) there is no point sending more.
 */

const WARMUP_TEXT = 'أهلا';
const MIN_INTERVAL_MS = Number(process.env.OMNITTS_WARMUP_MIN_INTERVAL_MS) || 30_000;

let lastWarmupAt = 0;

export type WarmupResult =
  | { status: 'sent'; jobId?: string }
  | { status: 'skipped'; reason: 'not_configured' | 'recent' }
  | { status: 'failed'; error: string };

export async function warmUpArabicTts(): Promise<WarmupResult> {
  const runUrl = process.env.OMNITTS_TTS_URL;
  const apiKey = process.env.OMNITTS_TTS_API_KEY;
  if (!runUrl || !apiKey) return { status: 'skipped', reason: 'not_configured' };

  const now = Date.now();
  if (now - lastWarmupAt < MIN_INTERVAL_MS) {
    return { status: 'skipped', reason: 'recent' };
  }
  lastWarmupAt = now;

  // Always use the async /run endpoint — never block on /runsync.
  const asyncUrl = runUrl.replace(/\/runsync$/, '/run');

  try {
    const res = await fetch(asyncUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        input: {
          input: WARMUP_TEXT,
          language: process.env.OMNITTS_TTS_LANGUAGE || 'arz',
          num_step: 8,
        },
        // Drop the job if no worker picks it up soon — it only exists to wake one.
        policy: { ttl: 120_000 },
      }),
      signal: AbortSignal.timeout(5_000),
    });
    const json = (await res.json().catch(() => ({}))) as { id?: string };
    if (!res.ok) {
      lastWarmupAt = 0;
      return { status: 'failed', error: `HTTP ${res.status}` };
    }
    return { status: 'sent', jobId: json.id };
  } catch (err) {
    lastWarmupAt = 0;
    return {
      status: 'failed',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
