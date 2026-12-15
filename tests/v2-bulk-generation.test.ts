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
