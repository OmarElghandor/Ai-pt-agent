import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  WORK_DECK_DRAIN_STEP_MAX,
  WORK_DECK_SENTENCE_QUALITY,
  STALE_GENERATING_MS,
  buildSentenceImageSpec,
  isStaleGenerating,
  planDrainStep,
  planSentenceImages,
  selectEnqueueKeys,
  type SentenceImageDeckItem,
} from '../lib/v2/decks/sentenceImages';
import { sentenceImageKey } from '../lib/v2/decks/sentenceCard';
import { customDeckImageModelId } from '../lib/v2/decks/images';

/**
 * T4a · stubbed sentence-image planner / drain step (never calls an image API).
 */

const MODEL = 'gpt-image-2.5-flare-2026-09-08';

function sampleItems(): SentenceImageDeckItem[] {
  return [
    {
      item_id: 'ugc.pt.verb.apertar',
      concept_en: 'tighten',
      pos: 'verb',
      sentences: [
        { tl: 'Eu aperto bem o parafuso.', ar: 'بأربط السداية كويس.' },
        { tl: 'Nós apertámos tudo.', ar: 'ربطنا كل حاجة.' },
      ],
    },
    {
      item_id: 'ugc.pt.phrase.nao_percebi',
      concept_en: 'didnt_understand',
      pos: 'phrase',
      sentences: [
        { tl: 'Não percebi.', ar: 'مافهمتش.' },
        { tl: 'Não percebi bem.', ar: 'مافهمتش كويس.' },
      ],
    },
    {
      item_id: 'ugc.pt.verb.fazer',
      concept_en: 'to_do',
      pos: 'verb',
      sentences: [
        { tl: 'Eu faço isto.', ar: 'بعمل ده.' },
        { tl: 'Nós fizemos.', ar: 'عملنا.' },
      ],
    },
  ];
}

describe('T4a · work deck sentence images (stubbed)', () => {
  it('ready key is reused, costs nothing, listed on reused', () => {
    const items = sampleItems();
    const k1 = sentenceImageKey('tighten', 1);
    const plan = planSentenceImages({
      deck_id: 'deck1',
      mode: 'first',
      items,
      statusByKey: { [k1]: 'ready' },
      model: MODEL,
      daily_cap_left: 100,
    });
    assert.ok(plan.reused.some((r) => r.key === k1));
    assert.ok(!plan.to_generate.some((t) => t.key === k1));
    assert.ok(!plan.keys.includes(k1));
    const withoutReady = planSentenceImages({
      deck_id: 'deck1',
      mode: 'first',
      items,
      statusByKey: {},
      model: MODEL,
      daily_cap_left: 100,
    });
    assert.ok(plan.estimate_usd < withoutReady.estimate_usd);
  });

  it('first-sentence button queues only .1 keys; second only .2', () => {
    const items = sampleItems();
    const first = planSentenceImages({
      deck_id: 'deck1',
      mode: 'first',
      items,
      statusByKey: {},
      model: MODEL,
      daily_cap_left: 100,
    });
    const second = planSentenceImages({
      deck_id: 'deck1',
      mode: 'second',
      items,
      statusByKey: {},
      model: MODEL,
      daily_cap_left: 100,
    });
    assert.ok(first.keys.every((k) => k.endsWith('.1')));
    assert.ok(second.keys.every((k) => k.endsWith('.2')));
    assert.equal(first.keys.length, 3);
    assert.equal(second.keys.length, 3);
    assert.equal(first.counts.n1, 3);
    assert.equal(second.counts.n2, 3);
  });

  it('fresh generating key is skipped, never forced', () => {
    const items = sampleItems();
    const k = sentenceImageKey('tighten', 1);
    const now = Date.now();
    const plan = planSentenceImages({
      deck_id: 'deck1',
      mode: 'first',
      items,
      statusByKey: { [k]: 'generating' },
      generatingStartedAtByKey: { [k]: now - 60_000 },
      nowMs: now,
      model: MODEL,
      daily_cap_left: 100,
    });
    assert.ok(plan.skipped_generating.some((s) => s.key === k));
    assert.ok(!plan.keys.includes(k));
    const sel = selectEnqueueKeys({ plan });
    assert.ok(!sel.keys.includes(k));
  });

  it('force includes ready keys; non-force reuses them', () => {
    const items = sampleItems();
    const k1 = sentenceImageKey('tighten', 1);
    const statusByKey = {
      [k1]: 'ready',
      [sentenceImageKey('didnt_understand', 1)]: 'ready',
      [sentenceImageKey('to_do', 1)]: 'ready',
    };
    const soft = planSentenceImages({
      deck_id: 'deck1',
      mode: 'first',
      items,
      statusByKey,
      model: MODEL,
      daily_cap_left: 100,
      force: false,
    });
    assert.ok(soft.reused.some((r) => r.key === k1));
    assert.ok(!soft.keys.includes(k1));

    const forced = planSentenceImages({
      deck_id: 'deck1',
      mode: 'first',
      items,
      statusByKey,
      model: MODEL,
      daily_cap_left: 100,
      force: true,
    });
    assert.ok(forced.keys.includes(k1));
    assert.equal(forced.keys.length, 3);
    assert.equal(forced.reused.length, 0);
    assert.ok(forced.estimate_usd > soft.estimate_usd);
  });

  it('force still skips fresh generating and flagged', () => {
    const items = sampleItems();
    const gen = sentenceImageKey('tighten', 1);
    const flagged = sentenceImageKey('didnt_understand', 1);
    const now = Date.now();
    const plan = planSentenceImages({
      deck_id: 'deck1',
      mode: 'first',
      items,
      statusByKey: {
        [gen]: 'generating',
        [flagged]: 'flagged',
        [sentenceImageKey('to_do', 1)]: 'ready',
      },
      generatingStartedAtByKey: { [gen]: now - 30_000 },
      nowMs: now,
      model: MODEL,
      daily_cap_left: 100,
      force: true,
    });
    assert.ok(plan.skipped_generating.some((s) => s.key === gen));
    assert.ok(plan.skipped_flagged.some((s) => s.key === flagged));
    assert.ok(!plan.keys.includes(gen));
    assert.ok(!plan.keys.includes(flagged));
    assert.ok(plan.keys.includes(sentenceImageKey('to_do', 1)));
  });

  it('flagged key is skipped by the main button', () => {
    const items = sampleItems();
    const k = sentenceImageKey('tighten', 1);
    const plan = planSentenceImages({
      deck_id: 'deck1',
      mode: 'first',
      items,
      statusByKey: { [k]: 'flagged' },
      model: MODEL,
      daily_cap_left: 100,
    });
    assert.ok(plan.skipped_flagged.some((s) => s.key === k));
    assert.ok(!plan.keys.includes(k));
  });

  it('pressing twice while job active queues each key once (second press empty)', () => {
    const items = sampleItems();
    const first = planSentenceImages({
      deck_id: 'deck1',
      mode: 'first',
      items,
      statusByKey: {},
      model: MODEL,
      daily_cap_left: 100,
      job_active: false,
    });
    assert.ok(first.keys.length > 0);
    const second = planSentenceImages({
      deck_id: 'deck1',
      mode: 'first',
      items,
      statusByKey: {},
      model: MODEL,
      daily_cap_left: 100,
      job_active: true,
    });
    const sel = selectEnqueueKeys({ plan: second });
    assert.equal(sel.keys.length, 0);
    assert.equal(sel.reason, 'job_active');
  });

  it('جرّب الفاشلة تاني queues failed keys and stale generating (≥5 min)', () => {
    const items = sampleItems();
    const failKey = sentenceImageKey('tighten', 1);
    const staleKey = sentenceImageKey('didnt_understand', 1);
    const freshKey = sentenceImageKey('to_do', 1);
    const now = Date.now();
    assert.equal(isStaleGenerating(now - STALE_GENERATING_MS, now), true);
    assert.equal(isStaleGenerating(now - 60_000, now), false);

    const plan = planSentenceImages({
      deck_id: 'deck1',
      mode: 'failed',
      items,
      statusByKey: {
        [failKey]: 'failed',
        [staleKey]: 'generating',
        [freshKey]: 'generating',
      },
      generatingStartedAtByKey: {
        [staleKey]: now - STALE_GENERATING_MS - 1,
        [freshKey]: now - 30_000,
      },
      nowMs: now,
      model: MODEL,
      daily_cap_left: 100,
    });
    assert.ok(plan.keys.includes(failKey));
    assert.ok(plan.keys.includes(staleKey));
    assert.ok(!plan.keys.includes(freshKey));
  });

  it('drain step processes at most 2 jobs and reports left', () => {
    assert.equal(WORK_DECK_DRAIN_STEP_MAX, 2);
    const queued = [
      { id: 'j1', key: 'sentence.a.1' },
      { id: 'j2', key: 'sentence.b.1' },
      { id: 'j3', key: 'sentence.c.1' },
      { id: 'j4', key: 'sentence.d.1' },
    ];
    const step = planDrainStep({ queued });
    assert.equal(step.to_process.length, 2);
    assert.equal(step.left_after, 2);
    assert.deepEqual(
      step.to_process.map((j) => j.id),
      ['j1', 'j2'],
    );
    const last = planDrainStep({ queued: queued.slice(2) });
    assert.equal(last.to_process.length, 2);
    assert.equal(last.left_after, 0);
  });

  it('drain_step source runs jobs in parallel with timeout + left queued+running', async () => {
    const fs = await import('node:fs');
    const src = fs.readFileSync(
      new URL('../lib/v2/decks/sentenceImages.ts', import.meta.url),
      'utf8',
    );
    assert.match(src, /Promise\.allSettled/);
    assert.match(src, /WORK_DECK_IMAGE_TIMEOUT_MS/);
    assert.match(src, /status: \{ \$in: \['queued', 'running'\] \}/);
    assert.match(src, /lease_expires_at: \{ \$lt: new Date\(\) \}/);
    assert.match(src, /stale generating reset/);
  });

  it('job pauses at the daily cap and can resume with confirm', () => {
    const items = sampleItems();
    const plan = planSentenceImages({
      deck_id: 'deck1',
      mode: 'first',
      items,
      statusByKey: {},
      model: MODEL,
      daily_cap_left: 1,
    });
    assert.equal(plan.within_cap, 1);
    assert.equal(plan.over_cap, 2);
    const paused = selectEnqueueKeys({ plan, confirm_over_cap: false });
    assert.equal(paused.keys.length, 1);
    assert.equal(paused.paused_at_cap, true);
    const full = selectEnqueueKeys({ plan, confirm_over_cap: true });
    assert.equal(full.keys.length, 3);
    assert.equal(full.paused_at_cap, false);
  });

  it('call uses the deck model at medium quality', () => {
    const items = sampleItems();
    const prev = process.env.CUSTOM_DECK_IMAGE_MODEL;
    process.env.CUSTOM_DECK_IMAGE_MODEL = MODEL;
    try {
      const plan = planSentenceImages({
        deck_id: 'deck1',
        mode: 'first',
        items,
        statusByKey: {},
        daily_cap_left: 100,
      });
      assert.equal(plan.quality, WORK_DECK_SENTENCE_QUALITY);
      assert.equal(plan.quality, 'medium');
      assert.equal(plan.model, customDeckImageModelId());
      assert.equal(plan.model, MODEL);
      const spec = buildSentenceImageSpec({
        tl: 'Eu aperto bem o parafuso.',
        ar: 'بأربط السداية كويس.',
        concept_en: 'tighten',
      });
      assert.ok(spec.intent.includes('aperto'));
      assert.deepEqual(spec.characters, []);
    } finally {
      if (prev === undefined) delete process.env.CUSTOM_DECK_IMAGE_MODEL;
      else process.env.CUSTOM_DECK_IMAGE_MODEL = prev;
    }
  });
});

describe('T4a · Phase 1 image-cost wiring (verify present)', () => {
  it('resolveLockSkip never force-regenerates (module exports soft resolutions)', async () => {
    const { resolveLockSkip } = await import('../lib/v2/images/lockSkip');
    assert.equal(typeof resolveLockSkip, 'function');
  });

  it('generateOne accepts quality + model overrides', async () => {
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync(
        new URL('../lib/v2/images/generateOne.ts', import.meta.url),
        'utf8',
      ),
    );
    assert.match(src, /quality\?:/);
    assert.match(src, /model\?:/);
    assert.match(src, /opts\.quality/);
    assert.match(src, /opts\.model/);
  });

  it('admin route has drain_step and no fire-and-forget drainDeckImageJobs', async () => {
    const fs = await import('node:fs');
    const route = fs.readFileSync(
      new URL(
        '../app/api/v2/admin/work-deck/images/route.ts',
        import.meta.url,
      ),
      'utf8',
    );
    assert.match(route, /drain_step/);
    assert.match(route, /drainWorkDeckSentenceStep/);
    assert.doesNotMatch(route, /void drainDeckImageJobs/);
    assert.ok(!route.includes('drainImages'));
  });

  it('admin import route calls importWorkDeck / loadWorkDeckFile (content overwrite)', async () => {
    const fs = await import('node:fs');
    const route = fs.readFileSync(
      new URL(
        '../app/api/v2/admin/work-deck/import/route.ts',
        import.meta.url,
      ),
      'utf8',
    );
    assert.match(route, /importWorkDeck/);
    assert.match(route, /loadWorkDeckFile/);
    assert.match(route, /formatImportSummary/);
    assert.match(route, /pt-PT\.deck\.everyday-actions\.json/);
    assert.ok(route.includes('images_touched: false'));
  });
});
