/**
 * Pool concurrency for bulk lesson generation (24 §5).
 */

export function lessonGenConcurrency(
  env: NodeJS.ProcessEnv = process.env,
): number {
  const n = Number(env.LESSON_GEN_CONCURRENCY);
  if (Number.isFinite(n) && n >= 1) return Math.min(Math.floor(n), 16);
  return 4;
}

export function levelImagesConcurrency(
  env: NodeJS.ProcessEnv = process.env,
): number {
  const raw =
    env.LEVEL_IMAGES_CONCURRENCY?.trim() ||
    env.LEVEL_IMAGE_CONCURRENCY?.trim();
  const n = Number(raw);
  if (Number.isFinite(n) && n >= 2) return Math.min(Math.floor(n), 10);
  return 5;
}

export const DRAIN_DEADLINE_MS = 240_000;
export const DRAIN_HEARTBEAT_MS = 90_000;
export const DRAIN_STALE_WARN_MS = 10 * 60 * 1000;
export const DRAIN_SECRET_HEADER = 'DRAIN_SECRET';
