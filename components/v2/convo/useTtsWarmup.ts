'use client';

import { useEffect } from 'react';

/**
 * Wake the Arabic TTS worker as soon as a conversation screen opens.
 * Fire-and-forget: errors are ignored, nothing blocks the UI.
 */
export function useTtsWarmup(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    fetch('/api/v2/tts/warmup', { method: 'POST', keepalive: true }).catch(
      () => {
        /* ignore — warm-up is best effort */
      },
    );
  }, [enabled]);
}
