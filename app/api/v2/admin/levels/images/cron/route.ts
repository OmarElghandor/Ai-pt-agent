/**
 * Daily backup: kick continue for every running level image batch (22 §9).
 */

import { NextResponse, after } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  LEVEL_IMAGES_CONTINUE_HEADER,
  countLevelsScopeJobsLeft,
  drainLevelsSceneUntilIdle,
  isLevelsBatchLevel,
  type LevelsBatchLevel,
} from '@/lib/v2/decks/levelsImageBatch';
import { V2LevelsImageBatchModel } from '@/lib/v2/mongo/models';

export const runtime = 'nodejs';
export const maxDuration = 300;

function cronEnabled(): boolean {
  const raw = process.env.LEVEL_IMAGES_CRON?.trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes';
}

function secretOk(req: Request): boolean {
  const continueSecret = process.env.LEVEL_IMAGES_CONTINUE_SECRET?.trim();
  const gotContinue = req.headers.get(LEVEL_IMAGES_CONTINUE_HEADER)?.trim();
  if (continueSecret && gotContinue && gotContinue === continueSecret) {
    return true;
  }
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const auth = req.headers.get('authorization')?.trim();
    if (auth === `Bearer ${cronSecret}`) return true;
  }
  return false;
}

async function authorize(req: Request): Promise<Response | null> {
  if (secretOk(req)) return null;
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!cronEnabled() && process.env.NODE_ENV === 'production') {
    return NextResponse.json(
      { error: 'LEVEL_IMAGES_CRON not enabled' },
      { status: 403 },
    );
  }
  return null;
}

async function kickRunningBatches() {
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }
  await connectMongo();
  const batches = await V2LevelsImageBatchModel()
    .find({ status: 'running' })
    .lean();

  const started: string[] = [];
  const skipped: Array<{ level: string; reason: string }> = [];

  for (const b of batches) {
    const levelRaw = String(b.level ?? '');
    if (!isLevelsBatchLevel(levelRaw)) continue;
    const level = levelRaw as LevelsBatchLevel;
    const left = await countLevelsScopeJobsLeft(level);
    if (left <= 0) {
      skipped.push({ level, reason: 'no_jobs' });
      continue;
    }
    started.push(level);
    after(async () => {
      try {
        const r = await drainLevelsSceneUntilIdle({ level });
        console.info(
          '[v2-admin levels images] cron drain',
          level,
          `processed=${r.processed} done=${r.done} locked=${r.locked ?? false}`,
        );
      } catch (err) {
        console.error(
          '[v2-admin levels images] cron drain failed',
          level,
          err instanceof Error ? err.message : err,
        );
      }
    });
  }

  return NextResponse.json({
    ok: true,
    started,
    skipped,
    drain: 'server',
  });
}

export async function GET(req: Request) {
  const denied = await authorize(req);
  if (denied) return denied;
  if (!cronEnabled() && !secretOk(req)) {
    return NextResponse.json(
      { error: 'LEVEL_IMAGES_CRON not enabled' },
      { status: 403 },
    );
  }
  return kickRunningBatches();
}

export async function POST(req: Request) {
  const denied = await authorize(req);
  if (denied) return denied;
  return kickRunningBatches();
}
