/**
 * Internal / admin kick to continue a level or deck image drain (22 §9 Q3).
 * Protected by LEVEL_IMAGES_CONTINUE_SECRET header or admin session.
 */

import { NextResponse, after } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { enqueueLevelsSceneImages } from '@/lib/v2/decks/levelsSceneEnqueue';
import {
  LEVEL_IMAGES_CONTINUE_HEADER,
  countLevelsScopeJobsLeft,
  drainLevelsSceneUntilIdle,
  drainLevelsScopeUntilIdle,
  isLevelsBatchLevel,
  isOrphanedIncompleteBatch,
  releaseBatchDrainLock,
  type LevelsBatchLevel,
} from '@/lib/v2/decks/levelsImageBatch';
import { V2LevelsImageBatchModel } from '@/lib/v2/mongo/models';

export const runtime = 'nodejs';
export const maxDuration = 300;

function secretOk(req: Request): boolean {
  const expected = process.env.LEVEL_IMAGES_CONTINUE_SECRET?.trim();
  if (!expected) return false;
  const got = req.headers.get(LEVEL_IMAGES_CONTINUE_HEADER)?.trim();
  return Boolean(got && got === expected);
}

async function authorize(req: Request): Promise<Response | null> {
  if (secretOk(req)) return null;
  return denyUnlessV2Admin();
}

export async function POST(req: Request) {
  const denied = await authorize(req);
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    level?: string;
    scope?: string;
  };
  const levelRaw = String(body.level ?? '').trim();
  const scopeRaw = String(body.scope ?? '').trim();

  if (levelRaw && isLevelsBatchLevel(levelRaw)) {
    const level = levelRaw as LevelsBatchLevel;
    await connectMongo();
    const batch = await V2LevelsImageBatchModel()
      .findOne({ level, status: 'running' })
      .sort({ updatedAt: -1 })
      .lean();
    if (!batch) {
      return NextResponse.json({
        ok: true,
        started: false,
        reason: 'no_running_batch',
      });
    }
    const left = await countLevelsScopeJobsLeft(level);
    const done = Number(batch.done ?? 0);
    const failed = Number(batch.failed ?? 0);
    const total = Number(batch.total ?? 0);
    const drainingRaw = (batch as { draining_until?: Date }).draining_until;
    const orphaned = isOrphanedIncompleteBatch({
      status: 'running',
      jobs_left: left,
      done,
      failed,
      total,
      draining_until: drainingRaw ?? null,
    });
    if (left <= 0 && !orphaned) {
      return NextResponse.json({
        ok: true,
        started: false,
        reason: 'no_jobs',
      });
    }
    after(async () => {
      try {
        if (orphaned) {
          await enqueueLevelsSceneImages(level);
          await releaseBatchDrainLock(level);
        }
        const r = await drainLevelsSceneUntilIdle({ level });
        console.info(
          '[v2-admin levels images] continue drain',
          level,
          `orphaned=${orphaned} processed=${r.processed} done=${r.done} locked=${r.locked ?? false} continued=${r.continued ?? false}`,
        );
      } catch (err) {
        console.error(
          '[v2-admin levels images] continue drain failed',
          level,
          err instanceof Error ? err.message : err,
        );
      }
    });
    return NextResponse.json({
      ok: true,
      started: true,
      level,
      jobs_left: left,
      re_enqueued: orphaned,
      drain: 'server',
    });
  }

  if (scopeRaw && !isLevelsBatchLevel(scopeRaw)) {
    const left = await countLevelsScopeJobsLeft(scopeRaw);
    if (left <= 0) {
      return NextResponse.json({
        ok: true,
        started: false,
        reason: 'no_jobs',
        scope: scopeRaw,
      });
    }
    after(async () => {
      try {
        const r = await drainLevelsScopeUntilIdle({ scope: scopeRaw });
        console.info(
          '[v2-admin levels images] continue scope drain',
          scopeRaw,
          `processed=${r.processed} done=${r.done} locked=${r.locked ?? false}`,
        );
      } catch (err) {
        console.error(
          '[v2-admin levels images] continue scope drain failed',
          scopeRaw,
          err instanceof Error ? err.message : err,
        );
      }
    });
    return NextResponse.json({
      ok: true,
      started: true,
      scope: scopeRaw,
      jobs_left: left,
      drain: 'server',
    });
  }

  return NextResponse.json(
    { error: 'level (A1|A2|B1|work) or deck scope required' },
    { status: 400 },
  );
}
