import { NextResponse, after } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { retryFailedForDay } from '@/lib/v2/generation/batches/control';
import { drainBatches } from '@/lib/v2/generation/batches/drain';
import { runWorkerUntilIdle } from '@/lib/v2/generation/jobs';
import { LESSON_TEXT_KINDS } from '@/lib/v2/generation/prepare/lessonDag';
import { mongoConfigured } from '@/lib/mongo';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ day: string }> },
) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  const { day: dayRaw } = await ctx.params;
  const day = Number(dayRaw);
  if (!Number.isInteger(day) || day < 1 || day > 90) {
    return NextResponse.json({ error: 'invalid day' }, { status: 400 });
  }

  const result = await retryFailedForDay({ day });
  if (result.ok) {
    after(async () => {
      try {
        if (result.batch_id) {
          await drainBatches({
            pool: 'all',
            batchId: result.batch_id,
            preferInProcessContinue: true,
          });
        } else {
          const workerId = `admin-retry-${process.pid}-${Date.now().toString(36)}`;
          await runWorkerUntilIdle(workerId, {
            maxEmptyRounds: 3,
            idleMs: 2000,
            deadlineMs: 280_000,
            filter: {
              day,
              version: result.version ?? undefined,
              targetLang: 'pt-PT',
              kinds: LESSON_TEXT_KINDS,
            },
          });
        }
      } catch (err) {
        console.error(
          '[v2-admin lessons retry-failed] drain failed',
          day,
          err instanceof Error ? err.message : err,
        );
      }
    });
  }

  return NextResponse.json(result);
}
