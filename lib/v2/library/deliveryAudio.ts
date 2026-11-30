/**
 * Delivery → TTS tag/speed and pause_before helpers (14e §4.2–4.3). Pure.
 */
import {
  LINE_DELIVERIES,
  type LineDelivery,
  type PauseBefore,
} from './types';

export const PAUSE_MS: Record<PauseBefore, number> = {
  short: 150,
  normal: 350,
  long: 800,
};

/** Speed multiplier vs character base when the model has no audio tags. */
export const DELIVERY_SPEED: Record<LineDelivery, number> = {
  neutral: 1,
  happy: 1.02,
  laughing: 1.02,
  surprised: 1.03,
  tired: 0.95,
  annoyed: 1.02,
  whisper: 0.97,
  excited: 1.05,
  hesitant: 0.96,
};

/** Optional ElevenLabs-style tags when the chosen model supports them. */
export const DELIVERY_TAGS: Partial<Record<LineDelivery, string>> = {
  laughing: '[laughs]',
  surprised: '[surprised]',
  whisper: '[whispers]',
  tired: '[sighs]',
};

export function normalizeDelivery(raw: unknown): LineDelivery {
  if (
    typeof raw === 'string' &&
    (LINE_DELIVERIES as readonly string[]).includes(raw)
  ) {
    return raw as LineDelivery;
  }
  return 'neutral';
}

export function deliverySpeedFactor(delivery: LineDelivery): number {
  return DELIVERY_SPEED[delivery] ?? 1;
}

export function deliveryTag(
  delivery: LineDelivery,
  supportsTags: boolean,
): string | null {
  if (!supportsTags) return null;
  return DELIVERY_TAGS[delivery] ?? null;
}

/**
 * Assign pause_before: short after backchannel/cut; long when beat changes;
 * otherwise normal. Model may suggest long via suggestLong.
 */
export function assignPauseBefore(
  lines: {
    beat?: number;
    cut?: boolean;
    backchannel?: boolean;
    suggest_long?: boolean;
  }[],
): PauseBefore[] {
  return lines.map((l, i) => {
    if (l.suggest_long) return 'long';
    if (i === 0) return 'normal';
    const prev = lines[i - 1]!;
    if (prev.cut || prev.backchannel) return 'short';
    if (
      typeof l.beat === 'number' &&
      typeof prev.beat === 'number' &&
      l.beat !== prev.beat
    ) {
      return 'long';
    }
    return 'normal';
  });
}

export function pauseMs(p: PauseBefore): number {
  return PAUSE_MS[p] ?? PAUSE_MS.normal;
}
