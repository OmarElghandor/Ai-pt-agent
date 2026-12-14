const TTS_CAP_MS = 6000;

/** Play a pre-recorded URL (Nour chat lines). */
export async function playAudioUrl(
  url: string,
  signal: AbortSignal,
  playbackRate = 1,
): Promise<void> {
  const trimmed = url.trim();
  if (!trimmed || signal.aborted) return;
  try {
    const audio = new Audio(trimmed);
    audio.playbackRate = playbackRate > 0 ? playbackRate : 1;
    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      const cap = window.setTimeout(() => {
        audio.pause();
        finish();
      }, TTS_CAP_MS);
      const onAbort = () => {
        window.clearTimeout(cap);
        audio.pause();
        finish();
      };
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
      audio.onended = () => {
        window.clearTimeout(cap);
        signal.removeEventListener('abort', onAbort);
        finish();
      };
      audio.onerror = () => {
        window.clearTimeout(cap);
        finish();
      };
      void audio.play().catch(() => {
        window.clearTimeout(cap);
        finish();
      });
    });
  } catch {
    // ignore
  }
}

/** Prefer recorded `audio_url`, else live TTS. */
export async function playTeacherLine(opts: {
  text: string;
  audioUrl?: string | null;
  signal: AbortSignal;
}): Promise<void> {
  const url = opts.audioUrl?.trim();
  if (url) {
    await playAudioUrl(url, opts.signal);
    return;
  }
  await playSpeech(opts.text, 'ar', opts.signal);
}

/** Plays one line through /api/tts. Resolves on end, cancel, or a 6s cap. */
export async function playSpeech(
  text: string,
  lang: 'pt' | 'ar',
  signal: AbortSignal,
  playbackRate = 1,
): Promise<void> {
  const trimmed = text.trim();
  if (!trimmed || signal.aborted) return;
  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: trimmed, lang }),
      signal,
    });
    if (!res.ok || signal.aborted) return;
    const blob = await res.blob();
    if (signal.aborted) return;
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.playbackRate = playbackRate > 0 ? playbackRate : 1;
    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        URL.revokeObjectURL(url);
        resolve();
      };
      const cap = window.setTimeout(() => {
        audio.pause();
        finish();
      }, TTS_CAP_MS);
      const onAbort = () => {
        window.clearTimeout(cap);
        audio.pause();
        finish();
      };
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
      audio.onended = () => {
        window.clearTimeout(cap);
        signal.removeEventListener('abort', onAbort);
        finish();
      };
      audio.onerror = () => {
        window.clearTimeout(cap);
        finish();
      };
      void audio.play().catch(() => {
        window.clearTimeout(cap);
        finish();
      });
    });
  } catch {
    // Fetch abort or TTS unavailable. The read timer still advances the step.
  }
}
