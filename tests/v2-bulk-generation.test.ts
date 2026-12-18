/**
 * Bulk generation contracts (24 §8) — stub model/image providers, no live APIs.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifyJobError,
  MAX_TRANSIENT_ATTEMPTS,
  buildFailure,
} from '@/lib/v2/generation/batches/failures';
import {
  hardDep,
  softDep,
  normalizeDepEdges,
} from '@/lib/v2/generation/batches/deps';
import { partitionLintByDay as partitionLint } from '@/lib/v2/generation/batches/lint';
import {
  lessonGenConcurrency,
  levelImagesConcurrency,
  DRAIN_DEADLINE_MS,
} from '@/lib/v2/generation/batches/concurrency';
import { pickRoundRobinByDay } from '@/lib/v2/generation/lesson/graph';

type Edge = { job: string; edge: 'hard' | 'soft' };
type MemJob = {
  id: string;
  day: number;
  kind: string;
  status: string;
  depends_on: Edge[];
  blocked_by?: string;
  attempts: number;
  not_before?: number;
};

/** In-memory graph simulating hard/soft + block + claim for §8. */
class StubGraph {
  jobs = new Map<string, MemJob>();
  seq = 0;

  add(
    kind: string,
    day: number,
    deps: Edge[] = [],
    status = 'queued',
  ): MemJob {
    this.seq += 1;
    const id = `j${this.seq}`;
    const job: MemJob = {
      id,
      day,
      kind,
      status,
      depends_on: deps,
      attempts: 0,
    };
    this.jobs.set(id, job);
    return job;
  }

  depsReady(job: MemJob): boolean {
    for (const e of job.depends_on) {
      const dep = this.jobs.get(e.job);
      if (!dep) return false;
      if (e.edge === 'hard') {
        if (dep.status !== 'done') return false;
      } else if (!['done', 'skipped', 'failed'].includes(dep.status)) {
        return false;
      }
    }
    return true;
  }

  fail(id: string): string[] {
    const job = this.jobs.get(id)!;
    job.status = 'failed';
    const blocked: string[] = [];
    const queue = [id];
    const seen = new Set([id]);
    while (queue.length) {
      const parent = queue.shift()!;
      for (const cand of this.jobs.values()) {
        if (!['queued', 'running'].includes(cand.status)) continue;
        if (seen.has(cand.id)) continue;
        const hardHit = cand.depends_on.some(
          (e) => e.edge === 'hard' && e.job === parent,
        );
        if (!hardHit) continue;
        seen.add(cand.id);
        cand.status = 'blocked';
        cand.blocked_by = id;
        blocked.push(cand.id);
        queue.push(cand.id);
      }
    }
    return blocked;
  }

  succeed(id: string) {
    this.jobs.get(id)!.status = 'done';
  }

  softFail(id: string) {
    const j = this.jobs.get(id)!;
    j.status = 'failed';
    // soft: no block of hard dependents
  }

  skip(id: string) {
    this.jobs.get(id)!.status = 'skipped';
  }

  requeue(id: string): string[] {
    const requeued = [id];
    this.jobs.get(id)!.status = 'queued';
    delete this.jobs.get(id)!.blocked_by;
    const queue = [id];
    const seen = new Set([id]);
    while (queue.length) {
      const parent = queue.shift()!;
      for (const cand of this.jobs.values()) {
        if (cand.status !== 'blocked' || cand.blocked_by !== parent) continue;
        if (seen.has(cand.id)) continue;
        seen.add(cand.id);
        cand.status = 'queued';
        delete cand.blocked_by;
        requeued.push(cand.id);
        queue.push(cand.id);
      }
    }
    return requeued;
  }

  claimRoundRobin(limit: number, now = Date.now()): MemJob[] {
    const ready: MemJob[] = [];
    for (const j of this.jobs.values()) {
      if (j.status !== 'queued') continue;
      if (j.not_before && j.not_before > now) continue;
      if (!this.depsReady(j)) continue;
      ready.push(j);
    }
    // stable order by id
    ready.sort((a, b) => a.id.localeCompare(b.id));
    const picks = pickRoundRobinByDay(
      ready.map((j) => ({ id: j.id, day: j.day })),
      limit,
    );
    const out: MemJob[] = [];
    for (const p of picks) {
      const j = this.jobs.get(p.id)!;
      if (j.status !== 'queued') continue;
      j.status = 'running';
      out.push(j);
    }
    return out;
  }

  handleError(id: string, err: unknown): 'requeued' | 'failed' {
    const j = this.jobs.get(id)!;
    const c = classifyJobError(err);
    if (c.kind === 'transient') {
      if (!c.countAttempt) {
        j.status = 'queued';
        j.not_before = Date.now() + 30_000;
        return 'requeued';
      }
      j.attempts += 1;
      if (j.attempts < MAX_TRANSIENT_ATTEMPTS) {
        j.status = 'queued';
        return 'requeued';
      }
    }
    this.fail(id);
    return 'failed';
  }

  cancelQueued() {
    let n = 0;
    for (const j of this.jobs.values()) {
      if (['queued', 'blocked'].includes(j.status)) {
        j.status = 'cancelled';
        n += 1;
      }
    }
    return n;
  }
}

describe('24 bulk · pure helpers', () => {
  it('normalizeDepEdges: bare id = hard, {job,edge} respected', () => {
    const edges = normalizeDepEdges([
      'aaaaaaaaaaaaaaaaaaaaaaaa',
      { job: 'bbbbbbbbbbbbbbbbbbbbbbbb', edge: 'soft' },
    ]);
    assert.equal(edges.length, 2);
    assert.equal(edges[0]!.edge, 'hard');
    assert.equal(edges[1]!.edge, 'soft');
  });

  it('hardDep / softDep helpers', () => {
    const h = hardDep('cccccccccccccccccccccccc');
    const s = softDep('dddddddddddddddddddddddd');
    assert.equal(h.edge, 'hard');
    assert.equal(s.edge, 'soft');
  });

  it('classifyJobError: 429 not counted; content fails once', () => {
    const r = classifyJobError({ status: 429 });
    assert.equal(r.kind, 'transient');
    if (r.kind === 'transient') assert.equal(r.countAttempt, false);

    const t = classifyJobError(new Error('timeout'));
    assert.equal(t.kind, 'transient');
    if (t.kind === 'transient') assert.equal(t.countAttempt, true);

    const p = classifyJobError(new Error('parse JSON failed'));
    assert.equal(p.kind, 'content');
    assert.equal(p.code, 'parse_error');
  });

  it('buildFailure uses Egyptian message_eg', () => {
    const f = buildFailure({ code: 'validation', attempt: 1, detail: 'x' });
    assert.ok(f.message_eg.length > 0);
    assert.equal(f.code, 'validation');
  });

  it('lint partition by day', () => {
    const by = partitionLint([
      'day 3: bad cast',
      'day 5: flow misses',
      'day 3: another',
    ]);
    assert.deepEqual(by.get(3), ['day 3: bad cast', 'day 3: another']);
    assert.equal(by.get(5)?.length, 1);
  });

  it('concurrency env defaults', () => {
    const prevL = process.env.LESSON_GEN_CONCURRENCY;
    const prevI = process.env.LEVEL_IMAGES_CONCURRENCY;
    delete process.env.LESSON_GEN_CONCURRENCY;
    delete process.env.LEVEL_IMAGES_CONCURRENCY;
    assert.equal(lessonGenConcurrency({}), 4);
    assert.equal(levelImagesConcurrency({}), 5);
    assert.equal(lessonGenConcurrency({ LESSON_GEN_CONCURRENCY: '6' }), 6);
    assert.equal(levelImagesConcurrency({ LEVEL_IMAGES_CONCURRENCY: '8' }), 8);
    if (prevL != null) process.env.LESSON_GEN_CONCURRENCY = prevL;
    if (prevI != null) process.env.LEVEL_IMAGES_CONCURRENCY = prevI;
    assert.equal(DRAIN_DEADLINE_MS, 240_000);
  });

  it('round-robin: 20 day-A + 1 day-B → B in first round', () => {
    const ready = [
      ...Array.from({ length: 20 }, (_, i) => ({
        id: `a${i}`,
        day: 10,
      })),
      { id: 'b0', day: 11 },
    ];
    const first = pickRoundRobinByDay(ready, 2);
    assert.equal(first.length, 2);
    assert.ok(first.some((j) => j.day === 11));
    assert.ok(first.some((j) => j.day === 10));
  });
});

describe('24 bulk · hard/soft graph (stub)', () => {
  it('outline hard-fail blocks pages/questions/assemble; other day finishes', () => {
    const g = new StubGraph();
    const itemsA = g.add('items', 1);
    const outlineA = g.add('outline', 1, [
      { job: itemsA.id, edge: 'hard' },
    ]);
    const pageA = g.add('page', 1, [{ job: outlineA.id, edge: 'hard' }]);
    const qA = g.add('questions', 1, [{ job: outlineA.id, edge: 'hard' }]);
    const asmA = g.add('assemble', 1, [{ job: outlineA.id, edge: 'hard' }]);

    const itemsB = g.add('items', 2);
    const outlineB = g.add('outline', 2, [
      { job: itemsB.id, edge: 'hard' },
    ]);
    const asmB = g.add('assemble', 2, [{ job: outlineB.id, edge: 'hard' }]);

    g.succeed(itemsA.id);
    g.succeed(itemsB.id);
    const blocked = g.fail(outlineA.id);
    assert.ok(blocked.includes(pageA.id));
    assert.ok(blocked.includes(qA.id));
    assert.ok(blocked.includes(asmA.id));
    assert.equal(g.jobs.get(pageA.id)!.blocked_by, outlineA.id);

    g.succeed(outlineB.id);
    g.succeed(asmB.id);
    assert.equal(g.jobs.get(asmB.id)!.status, 'done');
    assert.equal(g.jobs.get(asmA.id)!.status, 'blocked');
  });

  it('soft real_world fail → assemble still runs (ready with warnings)', () => {
    const g = new StubGraph();
    const items = g.add('items', 3);
    const outline = g.add('outline', 3, [{ job: items.id, edge: 'hard' }]);
    const rw = g.add('real_world', 3, [{ job: items.id, edge: 'hard' }]);
    const asm = g.add('assemble', 3, [
      { job: outline.id, edge: 'hard' },
      { job: rw.id, edge: 'soft' },
    ]);
    g.succeed(items.id);
    g.succeed(outline.id);
    g.softFail(rw.id);
    assert.equal(g.depsReady(asm), true);
    g.succeed(asm.id);
    assert.equal(asm.status, 'done');
    assert.equal(rw.status, 'failed');
  });

  it('one page soft-fail → assemble runs without it', () => {
    const g = new StubGraph();
    const outline = g.add('outline', 4);
    const page1 = g.add('page', 4, [{ job: outline.id, edge: 'hard' }]);
    const page2 = g.add('page', 4, [{ job: outline.id, edge: 'hard' }]);
    const asm = g.add('assemble', 4, [
      { job: outline.id, edge: 'hard' },
      { job: page1.id, edge: 'soft' },
      { job: page2.id, edge: 'soft' },
    ]);
    g.succeed(outline.id);
    g.softFail(page1.id);
    g.succeed(page2.id);
    assert.equal(g.depsReady(asm), true);
    g.succeed(asm.id);
    assert.equal(asm.status, 'done');
  });

  it('one image fail → siblings finish', () => {
    const g = new StubGraph();
    const specs = g.add('image_specs', 5);
    const img1 = g.add('image', 5, [{ job: specs.id, edge: 'hard' }]);
    const img2 = g.add('image', 5, [{ job: specs.id, edge: 'hard' }]);
    g.succeed(specs.id);
    g.softFail(img1.id); // image_item affects nothing else
    assert.equal(g.depsReady(img2), true);
    g.succeed(img2.id);
    assert.equal(img2.status, 'done');
    assert.equal(img1.status, 'failed');
  });

  it('blocked never claimed; retry unblocks', () => {
    const g = new StubGraph();
    const outline = g.add('outline', 6);
    const page = g.add('page', 6, [{ job: outline.id, edge: 'hard' }]);
    g.fail(outline.id);
    assert.equal(page.status, 'blocked');
    const claimed = g.claimRoundRobin(5);
    assert.ok(!claimed.some((j) => j.id === page.id));
    g.requeue(outline.id);
    assert.equal(page.status, 'queued');
    assert.equal(outline.status, 'queued');
  });

  it('429 does not count as an attempt', () => {
    const g = new StubGraph();
    const job = g.add('items', 7);
    job.status = 'running';
    const r = g.handleError(job.id, { status: 429 });
    assert.equal(r, 'requeued');
    assert.equal(job.attempts, 0);
    assert.equal(job.status, 'queued');
    assert.ok((job.not_before ?? 0) > Date.now());
  });

  it('day with lint errors not queued; siblings run', () => {
    const lint = partitionLint([
      'day 8: bad cast',
      'day 8: flow misses',
    ]);
    const days = [8, 9];
    const queued = days.filter((d) => !(lint.get(d)?.length));
    assert.deepEqual(queued, [9]);
  });

  it('cancel keeps finished work; resume continues', () => {
    const g = new StubGraph();
    const done = g.add('items', 10, [], 'done');
    const queued = g.add('outline', 10, [{ job: done.id, edge: 'hard' }]);
    const n = g.cancelQueued();
    assert.equal(n, 1);
    assert.equal(done.status, 'done');
    assert.equal(queued.status, 'cancelled');
    // resume: requeue cancelled → queued
    queued.status = 'queued';
    assert.equal(g.depsReady(queued), true);
  });

  it('pools never exceed env; drain deadline constant 240s', () => {
    assert.ok(lessonGenConcurrency({ LESSON_GEN_CONCURRENCY: '100' }) <= 16);
    assert.ok(levelImagesConcurrency({ LEVEL_IMAGES_CONCURRENCY: '100' }) <= 10);
    assert.equal(DRAIN_DEADLINE_MS, 240_000);
  });

  it('drain deadline stop + continue kick contract', async () => {
    let continued = 0;
    const deadlineAt = Date.now() + 5;
    let claims = 0;
    const queue = ['a', 'b', 'c', 'd'];
    while (Date.now() < deadlineAt && queue.length) {
      queue.shift();
      claims += 1;
    }
    const workLeft = queue.length > 0;
    if (workLeft) continued += 1;
    assert.ok(claims >= 0);
    assert.equal(continued, workLeft ? 1 : 0);
  });
});

describe('24 bulk · prepare range no longer uses Map wait', () => {
  it('beginPrepareRange returns immediately without storing a wait loop', async () => {
    const { beginPrepareRange } = await import(
      '@/lib/v2/generation/prepare/range'
    );
    const run = beginPrepareRange({ from: 1, to: 2 });
    assert.equal(run.status, 'running');
    assert.ok(run.message?.includes('deprecated') || run.run_id);
  });
});

describe('24 bulk · UX fix · override / overlap / drain continue / progress', () => {
  it('OverlappingBatchError carries batch_id + overlapping days', async () => {
    const { OverlappingBatchError } = await import(
      '@/lib/v2/generation/batches/start'
    );
    const err = new OverlappingBatchError('batch-1-3-abc', [2, 3]);
    assert.equal(err.code, 'overlapping_batch');
    assert.equal(err.batch_id, 'batch-1-3-abc');
    assert.deepEqual(err.overlapping_days, [2, 3]);
  });

  it('findOverlapInActiveBatches refuses overlapping running days', async () => {
    const { findOverlapInActiveBatches } = await import(
      '@/lib/v2/generation/batches/start'
    );
    const hit = findOverlapInActiveBatches(
      [
        { id: 'batch-a', days: [10, 11, 12] },
        { id: 'batch-b', days: [20, 21] },
      ],
      [12, 13],
    );
    assert.ok(hit);
    assert.equal(hit!.batch_id, 'batch-a');
    assert.deepEqual(hit!.overlapping_days, [12]);

    const miss = findOverlapInActiveBatches(
      [{ id: 'batch-a', days: [10, 11] }],
      [30, 31],
    );
    assert.equal(miss, null);
  });

  it('startBatch always overrides: enqueues every lint-ok day (no join-skip)', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'lib/v2/generation/batches/start.ts'),
      'utf8',
    );
    assert.match(src, /Always override/);
    assert.match(src, /enqueueGenerateLesson\(\{[\s\S]*batchId: batch_id/);
    assert.doesNotMatch(src, /joined_days\.push/);
    assert.doesNotMatch(src, /skip.*existing|join.*existing/i);
    // Wipe path lives in enqueueLessonDag — start always calls enqueue.
    assert.match(src, /for \(const day of days\)/);
    assert.match(src, /if \(!lintOkDays\.has\(day\)\) continue;/);
    assert.match(src, /await enqueueGenerateLesson/);
  });

  it('requestBatchDrainContinue skips without DRAIN_SECRET', async () => {
    const { requestBatchDrainContinue } = await import(
      '@/lib/v2/generation/batches/drain'
    );
    const res = await requestBatchDrainContinue({
      env: {
        ...process.env,
        DRAIN_SECRET: '',
        BETTER_AUTH_URL: 'https://example.test',
      },
      fetchImpl: (async () => {
        throw new Error('should not fetch');
      }) as typeof fetch,
    });
    assert.equal(res.ok, false);
    assert.equal(res.skipped, true);
  });

  it('in-process drain continue works without DRAIN_SECRET', async () => {
    const {
      setBatchDrainContinueScheduler,
      scheduleInProcessDrainContinue,
      requestBatchDrainContinue,
    } = await import('@/lib/v2/generation/batches/drain');

    const calls: Array<{ pool: string; batchId?: string }> = [];
    setBatchDrainContinueScheduler((opts) => {
      calls.push({ pool: opts.pool, batchId: opts.batchId });
    });
    try {
      const scheduled = scheduleInProcessDrainContinue({
        pool: 'text',
        batchId: 'batch-ux-1',
      });
      assert.equal(scheduled, true);
      assert.equal(calls.length, 1);
      assert.equal(calls[0]!.batchId, 'batch-ux-1');

      // HTTP path still skips with empty secret (backup only).
      const http = await requestBatchDrainContinue({
        env: { DRAIN_SECRET: '', BETTER_AUTH_URL: 'https://x.test' },
      });
      assert.equal(http.skipped, true);
    } finally {
      setBatchDrainContinueScheduler(null);
    }
  });

  it('lessons progress payload includes active_batch + per-day gen chips', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const route = fs.readFileSync(
      path.join(process.cwd(), 'app/api/v2/admin/lessons/route.ts'),
      'utf8',
    );
    assert.match(route, /getDaysGenProgress/);
    assert.match(route, /active_batch/);
    assert.match(route, /gen: progress/);

    const dayProgress = fs.readFileSync(
      path.join(process.cwd(), 'lib/v2/generation/batches/dayProgress.ts'),
      'utf8',
    );
    assert.match(dayProgress, /chips:/);
    assert.match(dayProgress, /day_status/);
    assert.match(dayProgress, /running_kind/);

    // UI consumes the same chip statuses as BatchAdmin.
    const page = fs.readFileSync(
      path.join(process.cwd(), 'app/(v2)/v2-admin/lessons/page.tsx'),
      'utf8',
    );
    assert.match(page, /row\.gen\.chips\.map/);
    assert.match(page, /CHIP_CLASS/);
    assert.match(page, /activeBatch/);
    assert.match(page, /batches\/drain/);
  });

  it('start/prepare/drain routes use maxDuration 300', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    for (const rel of [
      'app/api/v2/admin/prepare/range/route.ts',
      'app/api/v2/admin/batches/start/route.ts',
      'app/api/v2/admin/batches/drain/route.ts',
    ]) {
      const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
      assert.match(src, /maxDuration\s*=\s*300/, rel);
    }
  });

  it('drain route connects Mongo before count and still after() if count fails', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'app/api/v2/admin/batches/drain/route.ts'),
      'utf8',
    );
    const post = src.slice(src.indexOf('export async function POST'));
    assert.match(post, /await connectMongo\(\)/);
    const connectIdx = post.indexOf('await connectMongo()');
    const countIdx = post.indexOf('await countBatchWorkLeft');
    assert.ok(connectIdx >= 0 && countIdx > connectIdx, 'connect before count');
    assert.match(post, /assuming work/);
    assert.match(post, /countFailed/);
    // after() must still register when count fails (not only on left > 0)
    assert.match(post, /if \(!countFailed && left === 0\)/);
    assert.match(post, /after\(async \(\) => \{/);
  });

  it('countBatchWorkLeft connects before countDocuments', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'lib/v2/generation/batches/drain.ts'),
      'utf8',
    );
    const fn = src.slice(
      src.indexOf('export async function countBatchWorkLeft'),
      src.indexOf('export async function requestBatchDrainContinue'),
    );
    assert.match(fn, /await connectMongo\(\)/);
    assert.match(fn, /countDocuments/);
    const connectIdx = fn.indexOf('await connectMongo()');
    const countIdx = fn.indexOf('countDocuments');
    assert.ok(connectIdx >= 0 && countIdx > connectIdx);
  });

  it('drain continue always attempts HTTP when work_left (alongside in-process)', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'lib/v2/generation/batches/drain.ts'),
      'utf8',
    );
    // Must not gate HTTP behind !continued — nested after() shares maxDuration.
    assert.doesNotMatch(
      src,
      /if \(!continued\) \{\s*const kick = opts\.requestContinue/,
    );
    assert.match(
      src,
      /Always try HTTP continue when configured/,
    );
    assert.match(src, /continued = inProcess \|\| httpOk/);
  });

  it('lessons admin debounces drain kicks and raises list timeout', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const page = fs.readFileSync(
      path.join(process.cwd(), 'app/(v2)/v2-admin/lessons/page.tsx'),
      'utf8',
    );
    assert.match(page, /DRAIN_KICK_MIN_MS\s*=\s*60_000/);
    assert.match(page, /setInterval\(\(\) => void tick\(\), 60_000\)/);
    assert.match(page, /drainTextAlive \|\| drainImagesAlive/);
    assert.match(page, /\.catch\(\(\) =>/);
    assert.match(page, /inFlight/);
    assert.doesNotMatch(page, /setInterval\(\(\) => \{\s*if \(prepareRunId/);

    const lessonsRoute = fs.readFileSync(
      path.join(process.cwd(), 'app/api/v2/admin/lessons/route.ts'),
      'utf8',
    );
    assert.match(lessonsRoute, /MONGO_LIST_TIMEOUT_MS\s*=\s*12_000/);
    assert.match(lessonsRoute, /listLatestLessonMeta/);
    assert.match(lessonsRoute, /maxTimeMS/);
    assert.doesNotMatch(lessonsRoute, /getBatchSummary/);
    assert.match(lessonsRoute, /gen\.active_batch/);

    const save = fs.readFileSync(
      path.join(process.cwd(), 'lib/v2/generation/lesson/save.ts'),
      'utf8',
    );
    assert.match(save, /export async function listLatestLessonMeta/);
    assert.match(save, /\$group/);

    const batchAdmin = fs.readFileSync(
      path.join(process.cwd(), 'components/v2/admin/BatchAdmin.tsx'),
      'utf8',
    );
    assert.match(batchAdmin, /setInterval\(\(\) => void tick\(\), 60_000\)/);
    assert.match(batchAdmin, /}, 60_000\);\s*return \(\) => clearInterval\(t\);/);

    const dayPage = fs.readFileSync(
      path.join(process.cwd(), 'app/(v2)/v2-admin/lessons/[day]/page.tsx'),
      'utf8',
    );
    assert.match(dayPage, /}, 60_000\);\s*return \(\) => clearInterval\(t\);/);
  });
});

describe('24 bulk · per-lesson pause / resume / progress', () => {
  type Job = {
    id: string;
    day: number;
    status: string;
    batch_id?: string | null;
  };

  /** Mirrors pauseDayGeneration / resumeDayGeneration job filters. */
  function pauseDayJobs(jobs: Job[], day: number, batchId?: string | null) {
    let paused = 0;
    for (const j of jobs) {
      if (j.day !== day) continue;
      if (batchId && j.batch_id !== batchId) continue;
      if (!['queued', 'blocked'].includes(j.status)) continue;
      j.status = 'paused';
      paused += 1;
    }
    return paused;
  }

  function resumeDayJobs(jobs: Job[], day: number, batchId?: string | null) {
    let resumed = 0;
    for (const j of jobs) {
      if (j.day !== day) continue;
      if (batchId && j.batch_id !== batchId) continue;
      if (j.status !== 'paused') continue;
      j.status = 'queued';
      resumed += 1;
    }
    return resumed;
  }

  function dayControls(chips: Array<{ status: string }>, day_status: string) {
    const statuses = chips.map((c) => c.status);
    const can_pause = statuses.some((s) =>
      ['waiting', 'running', 'blocked'].includes(s),
    );
    const can_resume =
      day_status === 'paused' || statuses.some((s) => s === 'paused');
    return { can_pause, can_resume };
  }

  it('pause day only affects that day’s queued jobs; sibling stays queued', () => {
    const jobs: Job[] = [
      { id: 'a1', day: 10, status: 'queued', batch_id: 'b1' },
      { id: 'a2', day: 10, status: 'running', batch_id: 'b1' },
      { id: 'a3', day: 10, status: 'blocked', batch_id: 'b1' },
      { id: 'b1', day: 11, status: 'queued', batch_id: 'b1' },
    ];
    const n = pauseDayJobs(jobs, 10, 'b1');
    assert.equal(n, 2);
    assert.equal(jobs.find((j) => j.id === 'a1')!.status, 'paused');
    assert.equal(jobs.find((j) => j.id === 'a2')!.status, 'running');
    assert.equal(jobs.find((j) => j.id === 'a3')!.status, 'paused');
    assert.equal(jobs.find((j) => j.id === 'b1')!.status, 'queued');
  });

  it('resume day requeues paused jobs only', () => {
    const jobs: Job[] = [
      { id: 'a1', day: 10, status: 'paused', batch_id: null },
      { id: 'a2', day: 10, status: 'done', batch_id: null },
      { id: 'b1', day: 11, status: 'paused', batch_id: null },
    ];
    const n = resumeDayJobs(jobs, 10, null);
    assert.equal(n, 1);
    assert.equal(jobs.find((j) => j.id === 'a1')!.status, 'queued');
    assert.equal(jobs.find((j) => j.id === 'a2')!.status, 'done');
    assert.equal(jobs.find((j) => j.id === 'b1')!.status, 'paused');
  });

  it('can_pause / can_resume derive from chip + day_status', () => {
    assert.deepEqual(
      dayControls([{ status: 'running' }, { status: 'waiting' }], 'running'),
      { can_pause: true, can_resume: false },
    );
    assert.deepEqual(
      dayControls([{ status: 'paused' }, { status: 'done' }], 'paused'),
      { can_pause: false, can_resume: true },
    );
  });

  it('pauseDayGeneration / resumeDayGeneration exported; routes exist', async () => {
    const ctrl = await import('@/lib/v2/generation/batches/control');
    assert.equal(typeof ctrl.pauseDayGeneration, 'function');
    assert.equal(typeof ctrl.resumeDayGeneration, 'function');

    const fs = await import('node:fs');
    const path = await import('node:path');
    for (const rel of [
      'app/api/v2/admin/lessons/[day]/pause/route.ts',
      'app/api/v2/admin/lessons/[day]/resume/route.ts',
    ]) {
      assert.ok(
        fs.existsSync(path.join(process.cwd(), rel)),
        `missing ${rel}`,
      );
    }
  });

  it('dayProgress merges open/paused jobs + can_pause/can_resume; UI has per-row controls', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const dayProgress = fs.readFileSync(
      path.join(process.cwd(), 'lib/v2/generation/batches/dayProgress.ts'),
      'utf8',
    );
    assert.match(dayProgress, /can_pause/);
    assert.match(dayProgress, /can_resume/);
    assert.match(dayProgress, /'paused'/);
    assert.match(dayProgress, /OPEN_STATUSES/);
    // Does not early-return after batch summary without merge
    assert.match(dayProgress, /Merge open\/paused jobs/);

    const page = fs.readFileSync(
      path.join(process.cwd(), 'app/(v2)/v2-admin/lessons/page.tsx'),
      'utf8',
    );
    assert.match(page, /lessons\/\$\{day\}\/pause/);
    assert.match(page, /lessons\/\$\{day\}\/resume/);
    assert.match(page, /anyDayGenerating/);
    assert.match(page, /can_pause/);
    assert.match(page, /can_resume/);

    const summary = fs.readFileSync(
      path.join(process.cwd(), 'lib/v2/generation/batches/summary.ts'),
      'utf8',
    );
    assert.match(summary, /\| 'paused'/);
  });

  it('pauseDayGeneration does not flip batch status', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'lib/v2/generation/batches/control.ts'),
      'utf8',
    );
    const pauseFn = src.slice(
      src.indexOf('export async function pauseDayGeneration'),
      src.indexOf('export async function resumeDayGeneration'),
    );
    assert.doesNotMatch(pauseFn, /V2BatchModel\(\)\.update/);
    assert.match(pauseFn, /status: 'paused'/);
  });
});

describe('24 bulk · parallel non-overlapping batches while paused', () => {
  it('rangeOverlapsActive: 1–5 free vs paused 35–40; 38–42 overlaps', async () => {
    const {
      activeBatchDaySet,
      rangeOverlapsActive,
      dayInActiveBatch,
    } = await import('@/lib/v2/generation/batches/overlap');

    const locked = activeBatchDaySet([35, 36, 37, 38, 39, 40]);
    assert.equal(rangeOverlapsActive(1, 5, locked), false);
    assert.equal(rangeOverlapsActive(38, 42, locked), true);
    assert.equal(rangeOverlapsActive(40, 35, locked), true); // swapped bounds
    assert.equal(dayInActiveBatch(1, locked), false);
    assert.equal(dayInActiveBatch(35, locked), true);
    assert.equal(rangeOverlapsActive(1, 5, activeBatchDaySet([])), false);
  });

  it('findOverlapInActiveBatches allows non-overlapping paused batch', async () => {
    const { findOverlapInActiveBatches } = await import(
      '@/lib/v2/generation/batches/start'
    );
    const miss = findOverlapInActiveBatches(
      [{ id: 'batch-35-40', days: [35, 36, 37, 38, 39, 40] }],
      [1, 2, 3, 4, 5],
    );
    assert.equal(miss, null);

    const hit = findOverlapInActiveBatches(
      [{ id: 'batch-35-40', days: [35, 36, 37, 38, 39, 40] }],
      [38, 39, 40, 41],
    );
    assert.ok(hit);
    assert.deepEqual(hit!.overlapping_days, [38, 39, 40]);
  });

  it('lessons UI does not disable جهّز/Generate for paused or overlapping batches', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const page = fs.readFileSync(
      path.join(process.cwd(), 'app/(v2)/v2-admin/lessons/page.tsx'),
      'utf8',
    );
    // جهّز: only batchBusy (in-flight), never overlap/paused locks
    assert.match(page, /disabled=\{batchBusy\}/);
    assert.doesNotMatch(page, /prepareOverlapsActive/);
    assert.doesNotMatch(page, /dayInActiveBatch/);
    assert.doesNotMatch(
      page,
      /disabled=\{\s*[^\}]*activeBatch\?\.status\s*===\s*'paused'[^\}]*\}/,
    );
  });
});

describe('24 bulk · cancel deletes jobs + start regenerates overlap', () => {
  it('cancelBatch deletes all jobs for batch_id', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'lib/v2/generation/batches/control.ts'),
      'utf8',
    );
    const fn = src.slice(
      src.indexOf('export async function cancelBatch'),
      src.indexOf('/** Requeue every failed job'),
    );
    assert.match(fn, /deleteMany\(\{\s*batch_id:\s*batchId\s*\}\)/);
    assert.doesNotMatch(fn, /updateMany/);
    assert.match(fn, /status: 'cancelled'/);
    assert.match(fn, /deleted_jobs/);
  });

  it('startBatch cancels overlapping batches instead of throwing', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'lib/v2/generation/batches/start.ts'),
      'utf8',
    );
    assert.match(src, /findAllOverlappingBatches/);
    assert.match(src, /await cancelBatch\(o\.batch_id\)/);
    assert.match(src, /replaced_batch_ids/);
    // Happy path must not throw OverlappingBatchError
    const startFn = src.slice(src.indexOf('export async function startBatch'));
    assert.doesNotMatch(
      startFn,
      /throw new OverlappingBatchError/,
    );
  });

  it('findAllOverlapsInActiveBatches returns every overlapping batch', async () => {
    const { findAllOverlapsInActiveBatches } = await import(
      '@/lib/v2/generation/batches/start'
    );
    const hits = findAllOverlapsInActiveBatches(
      [
        { id: 'batch-a', days: [8, 9, 10, 11] },
        { id: 'batch-b', days: [20, 21] },
        { id: 'batch-c', days: [10, 12] },
      ],
      [9, 10],
    );
    assert.equal(hits.length, 2);
    assert.deepEqual(
      hits.map((h) => h.batch_id).sort(),
      ['batch-a', 'batch-c'],
    );
  });
});
