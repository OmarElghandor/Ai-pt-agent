/** Amplitude below this counts as silence (≈ −40 dBFS linear). */
const DEFAULT_AMP_THRESHOLD = 0.01;

function windowRms(mono: Float32Array, offset: number, count: number): number {
  let sum = 0;
  const end = Math.min(mono.length, offset + count);
  for (let i = offset; i < end; i++) {
    const v = mono[i]!;
    sum += v * v;
  }
  const n = end - offset;
  return n > 0 ? Math.sqrt(sum / n) : 0;
}

export type TrimSilenceResult = {
  buffer: AudioBuffer;
  /** Milliseconds of leading silence removed (for WordBoundary offset adjust). */
  leadingTrimMs: number;
};

/**
 * Trim leading and trailing silence from an AudioBuffer.
 * `windowMs` (~40) is the analysis hop used to decide quiet edges.
 */
export function trimSilenceWithContext(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
  opts?: { ampThreshold?: number; windowMs?: number },
): AudioBuffer {
  return trimSilenceDetailed(ctx, buffer, opts).buffer;
}

/** Like trimSilenceWithContext, but also returns leading trim in ms. */
export function trimSilenceDetailed(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
  opts?: { ampThreshold?: number; windowMs?: number },
): TrimSilenceResult {
  const ampThreshold = opts?.ampThreshold ?? DEFAULT_AMP_THRESHOLD;
  const windowMs = opts?.windowMs ?? 40;
  const { sampleRate, numberOfChannels, length } = buffer;
  if (length === 0) return { buffer, leadingTrimMs: 0 };

  const windowSamples = Math.max(
    1,
    Math.floor((sampleRate * windowMs) / 1000),
  );

  const mono = new Float32Array(length);
  for (let ch = 0; ch < numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      mono[i]! += data[i]! / numberOfChannels;
    }
  }

  let start = 0;
  while (start + windowSamples <= length) {
    if (windowRms(mono, start, windowSamples) >= ampThreshold) break;
    start += windowSamples;
  }

  let end = length;
  while (end - windowSamples >= start) {
    if (windowRms(mono, end - windowSamples, windowSamples) >= ampThreshold) {
      break;
    }
    end -= windowSamples;
  }

  const pad = Math.floor(sampleRate * 0.008);
  start = Math.max(0, start - pad);
  end = Math.min(length, end + pad);

  if (start === 0 && end === length) {
    return { buffer, leadingTrimMs: 0 };
  }
  if (end <= start) {
    return { buffer, leadingTrimMs: 0 };
  }

  const outLen = end - start;
  const trimmed = ctx.createBuffer(numberOfChannels, outLen, sampleRate);
  for (let ch = 0; ch < numberOfChannels; ch++) {
    trimmed
      .getChannelData(ch)
      .set(buffer.getChannelData(ch).subarray(start, end));
  }
  return {
    buffer: trimmed,
    leadingTrimMs: (start / sampleRate) * 1000,
  };
}
