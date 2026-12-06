/**
 * Ensure a ready pack exists for a window key (21 §5 / §7).
 * One build per window; waiters poll the same lock.
 * Failed rebuilds never replace an existing ready pack.
 */
import { buildConvoReviewPack, type GeneratePackFn, type PackBuildResult } from './buildPack';
import {
  claimPackBuild,
  getPackByWindowKey,
  insertFlaggedAttempt,
  markPackFlagged,
  saveReadyPack,
  waitForPack,
} from './packStore';
import type { ConvoPack } from './types';
import { isSeedWindowKey, windowDaysFromKey } from './windowKey';

export type EnsurePackResult = {
  pack: ConvoPack;
  /** True when this call ran (or waited on) a fresh build. */
  built: boolean;
  build?: PackBuildResult;
};

/**
 * Get or build the pack for a window. Seeds load immediately.
 * Missing → claim lock → build → save ready / flagged_attempt.
 * Parallel callers: only one builds; others wait.
 */
export async function ensureConvoReviewPack(opts: {
  windowKey: string;
  windowDays?: number[];
  generate?: GeneratePackFn;
  /** When true, rebuild even if ready (never for seeds unless forceSeeds). */
  force?: boolean;
  forceSeeds?: boolean;
  /**
   * When true (UI path): claim lock, kick off build in background, return
   * immediately with status building so the client can poll.
   * When false (scripts / jobs): wait for the build to finish.
   */
  asyncBuild?: boolean;
}): Promise<EnsurePackResult> {
  const days = opts.windowDays ?? windowDaysFromKey(opts.windowKey);
  if (!days.length) {
    throw new Error(`invalid window key: ${opts.windowKey}`);
  }

  const existing = await getPackByWindowKey(opts.windowKey);
  if (
    existing?.status === 'ready' &&
    !(opts.force && (!isSeedWindowKey(opts.windowKey) || opts.forceSeeds))
  ) {
    return { pack: existing, built: false };
  }
  // Flagged live (no ready) — rebuild unless async-only poll
  if (existing?.status === 'flagged' && !opts.force && opts.asyncBuild) {
    return { pack: existing, built: false };
  }

  if (existing?.status === 'building' && !opts.force) {
    if (opts.asyncBuild) {
      return { pack: existing, built: false };
    }
    const pack = await waitForPack(opts.windowKey);
    return { pack, built: true };
  }

  const claim = await claimPackBuild({
    windowKey: opts.windowKey,
    windowDays: days,
    force: opts.force,
  });

  if (!claim.claimed) {
    if (claim.pack.status === 'building') {
      if (opts.asyncBuild) {
        return { pack: claim.pack, built: false };
      }
      const pack = await waitForPack(opts.windowKey);
      return { pack, built: true };
    }
    return { pack: claim.pack, built: false };
  }

  const keepReady = claim.keepReady;

  if (opts.asyncBuild) {
    void runClaimedBuild({
      windowKey: opts.windowKey,
      windowDays: days,
      generate: opts.generate,
      forceSeeds: opts.forceSeeds,
      keepReady,
    });
    return {
      pack: keepReady ?? {
        window_key: opts.windowKey,
        window_days: days,
        version: 'building',
        status: 'building',
        scenes: [],
        beats: [],
      },
      built: true,
    };
  }

  return runClaimedBuild({
    windowKey: opts.windowKey,
    windowDays: days,
    generate: opts.generate,
    forceSeeds: opts.forceSeeds,
    keepReady,
  });
}

async function runClaimedBuild(opts: {
  windowKey: string;
  windowDays: number[];
  generate?: GeneratePackFn;
  forceSeeds?: boolean;
  keepReady?: ConvoPack;
}): Promise<EnsurePackResult> {
  let build: PackBuildResult;
  try {
    build = await buildConvoReviewPack({
      windowDays: opts.windowDays,
      generate: opts.generate,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (opts.keepReady?.status === 'ready') {
      return { pack: opts.keepReady, built: true };
    }
    const pack = await markPackFlagged(opts.windowKey, opts.windowDays, [
      `generate_failed: ${msg}`,
    ]);
    return { pack, built: true };
  }

  const cost = build.usage.reduce((s, u) => s + (u.cost_usd ?? 0), 0);

  if (build.pack.status === 'ready') {
    const pack = await saveReadyPack(build.pack, {
      force: opts.forceSeeds || Boolean(opts.keepReady),
      build_usage: build.usage,
      build_cost_usd: cost,
    });
    return { pack, built: true, build };
  }

  // Failed build — never replace ready
  if (opts.keepReady?.status === 'ready') {
    await insertFlaggedAttempt(build.pack, {
      warnings: build.failed_checks,
      build_usage: build.usage,
      build_cost_usd: cost,
    });
    return { pack: opts.keepReady, built: true, build };
  }

  const existingReady = await getPackByWindowKey(opts.windowKey);
  if (existingReady?.status === 'ready') {
    await insertFlaggedAttempt(build.pack, {
      warnings: build.failed_checks,
      build_usage: build.usage,
      build_cost_usd: cost,
    });
    return { pack: existingReady, built: true, build };
  }

  const pack = await markPackFlagged(
    opts.windowKey,
    opts.windowDays,
    build.failed_checks,
    {
      scenes: build.pack.scenes,
      beats: build.pack.beats,
      comebacks: build.pack.comebacks,
      build_usage: build.usage,
      build_cost_usd: cost,
    },
  );
  return { pack, built: true, build };
}

/** Fire-and-forget background enqueue after lesson complete. */
export function enqueueConvoReviewPackBuild(opts: {
  windowKey: string;
  windowDays: number[];
}): void {
  if (!opts.windowKey) return;
  void ensureConvoReviewPack({
    windowKey: opts.windowKey,
    windowDays: opts.windowDays,
  }).catch((err) => {
    console.error(
      '[convo-review] background pack build failed',
      opts.windowKey,
      err instanceof Error ? err.message : err,
    );
  });
}
