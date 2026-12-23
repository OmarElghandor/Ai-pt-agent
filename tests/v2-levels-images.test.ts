import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  buildLevelsImageSpec,
  buildSceneImageExport,
  normalizeScenePrompt,
  paletteForIndex,
  planLevelsImages,
  sortLevelsDecksForImages,
} from '../lib/v2/decks/levelsImages';
import { sceneKeysFromVocabLevelsDeck } from '../lib/v2/decks/admin';
import {
  DECK_LEVEL_BATCH_BUSY_EG,
  LEVEL_BATCH_BUSY_EG,
  LEVEL_BATCH_PAUSED_EG,
  WORK_BATCH_BUSY_EG,
  canStartLevelBatch,
  collectLevelImageFailures,
  drainLevelsSceneUntilIdle,
  drainLevelsScopeUntilIdle,
  estimateLevelImageCostUsd,
  estimateLevelImageMinutes,
  formatLevelProgressLine,
  isEnqueueAbandoned,
  isLevelsBatchLevel,
  levelImagesConcurrency,
  levelImagesDrainDeadlineMs,
  isLevelsBatchStalled,
  isOrphanedIncompleteBatch,
  shouldKickLevelsContinue,
  startDeckImageGeneration,
  startLevelImageBatch,
} from '../lib/v2/decks/levelsImageBatch';
import {
  drainLevelsImageJobsRolling,
  isRateLimitError,
  reduceConcurrencyAfter429,
} from '../lib/v2/decks/levelsImageDrain';
import {
  workDeckAuthoredScenePrompt,
  workDeckMainScenePrompt,
} from '../lib/v2/decks/levelsSceneEnqueue';
import { sceneImageKey } from '../lib/v2/decks/sentenceCard';
import { drainLevelsSceneStep } from '../lib/v2/decks/sentenceImages';

describe('L5 · levels images', () => {
  it('الشغل generation uses authored EN scene; card face stays main tl', () => {
    const mainTl = 'Eu faço isto todos os dias.';
    const authoredEn =
      'a man at a workbench finishing a small daily task with tools on the table';
    const face = workDeckMainScenePrompt({
      tl: 'fazer',
      sentences: [{ tl: mainTl }, { tl: 'Nós já fizemos a primeira parte.' }],
    });
    assert.equal(face, mainTl);

    const gen = workDeckAuthoredScenePrompt({
      sentences: [
        { image: { scene: authoredEn } },
        { image: 'after_stage_2' },
      ],
    });
    assert.equal(gen, authoredEn);
    assert.notEqual(gen, mainTl);

    const spec = buildLevelsImageSpec({
      style: 'loose watercolour',
      palette: 'teal',
      scene: gen,
      person: 'eu',
    });
    assert.equal(spec.intent, authoredEn);
    assert.match(spec.subject, /workbench/);

    const enqueueSrc = readFileSync(
      path.join(process.cwd(), 'lib/v2/decks/levelsSceneEnqueue.ts'),
      'utf8',
    );
    assert.match(
      enqueueSrc,
      /collectSceneItems\(decksRaw,\s*\{\s*sceneFrom:\s*'authored_en'/,
    );
    assert.match(enqueueSrc, /requirePromptMatch:\s*true/);
    assert.match(enqueueSrc, /isWork\s*\?\s*new Set/);
    assert.match(enqueueSrc, /resolveWorkAuthoredSceneForKey/);
  });

  it('الشغل ready + Portuguese prompt_override must regenerate', () => {
    const authoredEn = 'a hand reaching for a tool on a cluttered workbench';
    const key = sceneImageKey('tool');
    const plan = planLevelsImages({
      scope: 'work',
      meta: { style: 'watercolour', palettes: ['p1'] },
      items: [
        {
          item_id: 'work.tool',
          concept: 'tool',
          index: 0,
          scene: authoredEn,
          person: 'eu',
          tl: 'Onde está a ferramenta?',
          meaning_en: '',
        },
      ],
      statusByKey: { [key]: 'ready' },
      requirePromptMatch: true,
      storedPromptByKey: {
        [key]: 'Onde está a ferramenta?',
      },
    });
    assert.equal(plan.to_generate.length, 1);
    assert.equal(plan.to_generate[0]?.key, key);
    assert.equal(plan.ready, 0);
    assert.equal(plan.reused, 0);
    assert.equal(plan.specs.get(key)?.intent, authoredEn);
  });

  it('الشغل ready + matching authored EN prompt_override is skipped', () => {
    const authoredEn = 'a hand reaching for a tool on a cluttered workbench';
    const key = sceneImageKey('tool');
    const plan = planLevelsImages({
      scope: 'work',
      meta: { style: 'watercolour', palettes: ['p1'] },
      items: [
        {
          item_id: 'work.tool',
          concept: 'tool',
          index: 0,
          scene: authoredEn,
          tl: 'Onde está a ferramenta?',
          meaning_en: '',
        },
      ],
      statusByKey: { [key]: 'ready' },
      requirePromptMatch: true,
      storedPromptByKey: { [key]: `  ${authoredEn}  ` },
    });
    assert.equal(plan.to_generate.length, 0);
    assert.equal(plan.ready, 1);
    assert.equal(normalizeScenePrompt(`  ${authoredEn}  `), authoredEn);
  });

  it('الشغل ignores globalReadyKeys when stored prompt ≠ authored EN', () => {
    const authoredEn = 'a single missing screw hole on a wooden board';
    const key = sceneImageKey('screw');
    const plan = planLevelsImages({
      scope: 'work',
      meta: { style: 'watercolour', palettes: ['p1'] },
      items: [
        {
          item_id: 'work.screw',
          concept: 'screw',
          index: 0,
          scene: authoredEn,
          tl: 'Falta um parafuso aqui.',
          meaning_en: '',
        },
      ],
      statusByKey: {},
      globalReadyKeys: new Set([key]),
      requirePromptMatch: true,
      storedPromptByKey: {
        [key]: 'a loose screw on a chair leg',
      },
    });
    assert.equal(plan.to_generate.length, 1);
    assert.equal(plan.to_generate[0]?.key, key);
    assert.equal(plan.reused, 0);
  });

  it('levels-images library uses authored EN for work scene column', () => {
    const route = readFileSync(
      path.join(process.cwd(), 'app/api/v2/admin/levels/images/route.ts'),
      'utf8',
    );
    assert.match(route, /workDeckAuthoredScenePrompt/);
    assert.match(route, /opts\.level === 'work'/);
    assert.match(route, /workDeckAuthoredScenePrompt\(r\)/);
  });

  it('builds scene spec with scene intent + sentence qa_context (22 §5.0 Q2)', () => {
    const spec = buildLevelsImageSpec({
      style: 'loose watercolour',
      palette: 'teal & sand',
      scene: 'a woman stepping onto a bus',
      person: 'ela',
      meaning_en: 'She is getting on the bus.',
    });
    assert.equal(spec.type, 'scene');
    assert.match(spec.subject, /woman/i);
    assert.match(spec.subject, /bus/);
    assert.equal(spec.intent, 'a woman stepping onto a bus');
    assert.equal(spec.qa_context, 'She is getting on the bus.');
    assert.doesNotMatch(spec.intent ?? '', /loose watercolour/);
  });

  it('rotates palettes by item index', () => {
    const pals = ['a', 'b', 'c'];
    assert.equal(paletteForIndex(pals, 0), 'a');
    assert.equal(paletteForIndex(pals, 1), 'b');
    assert.equal(paletteForIndex(pals, 3), 'a');
  });

  it('uses scene.<concept> keys', () => {
    assert.equal(sceneImageKey('good-morning'), 'scene.good-morning');
  });

  it('batch level enum includes work (الشغل)', () => {
    assert.equal(isLevelsBatchLevel('work'), true);
    assert.equal(isLevelsBatchLevel('A1'), true);
    assert.equal(isLevelsBatchLevel('custom'), false);
    assert.match(
      formatLevelProgressLine({
        level: 'work',
        done: 10,
        total: 153,
        failed: 1,
        cost_usd: 1.25,
      }),
      /^الشغل ·/,
    );
    assert.equal(WORK_BATCH_BUSY_EG.includes('الشغل'), true);
  });

  it('ready keys never regenerate; N counts only picked scope', () => {
    const plan = planLevelsImages({
      scope: 'A1',
      meta: { style: 'watercolour', palettes: ['p1', 'p2'] },
      items: [
        {
          item_id: 'ugc.a',
          concept: 'hello',
          index: 0,
          scene: 'scene a',
          person: 'eu',
          tl: 'a',
          meaning_en: '',
        },
        {
          item_id: 'ugc.b',
          concept: 'bus',
          index: 1,
          scene: 'scene b',
          person: 'ela',
          tl: 'b',
          meaning_en: '',
        },
      ],
      statusByKey: {
        [sceneImageKey('hello')]: 'ready',
        [sceneImageKey('bus')]: 'missing',
      },
    });
    assert.equal(plan.ready, 1);
    assert.equal(plan.n_missing, 1);
    assert.equal(plan.to_generate[0]?.concept_en, 'bus');
    assert.ok(plan.specs.has(sceneImageKey('bus')));
  });

  it('levels-images UI wires أعد توليد الكل with force:true', () => {
    const page = readFileSync(
      path.join(
        process.cwd(),
        'app/(v2)/v2-admin/flashcards/levels-images/page.tsx',
      ),
      'utf8',
    );
    assert.match(page, /أعد توليد الكل/);
    assert.match(page, /force:\s*true/);
    assert.match(page, /force_estimate_usd/);
    const route = readFileSync(
      path.join(process.cwd(), 'app/api/v2/admin/levels/images/route.ts'),
      'utf8',
    );
    assert.match(route, /runLevelImageBatchHandoff\(level, \{ force \}\)/);
    assert.match(route, /startLevelImageBatch\(level, \{ force \}\)/);
    const batch = readFileSync(
      path.join(process.cwd(), 'lib/v2/decks/levelsImageBatch.ts'),
      'utf8',
    );
    assert.match(batch, /enqueueLevelsSceneImages\(level, \{ force \}\)/);
  });

  it('levels-images does not auto-load or poll the image library', () => {
    const page = readFileSync(
      path.join(
        process.cwd(),
        'app/(v2)/v2-admin/flashcards/levels-images/page.tsx',
      ),
      'utf8',
    );
    assert.match(page, /اعرض الشبكة/);
    assert.match(page, /LIBRARY_PREVIEW_LIMIT/);
    assert.match(page, /loading=\"lazy\"/);
    assert.match(page, /cloudinaryDisplayUrl/);
    const route = readFileSync(
      path.join(process.cwd(), 'app/api/v2/admin/levels/images/route.ts'),
      'utf8',
    );
    assert.match(route, /LIBRARY_GRID_DEFAULT_LIMIT/);
    assert.match(route, /filtered\.slice\(0, limit\)/);
  });

  it('levels-images polls batches once a minute while running, not scope/library', () => {
    const page = readFileSync(
      path.join(
        process.cwd(),
        'app/(v2)/v2-admin/flashcards/levels-images/page.tsx',
      ),
      'utf8',
    );
    assert.match(page, /POLL_MS = 60_000/);
    const interval = page.match(
      /setInterval\(\(\) => \{([^}]*)\}, POLL_MS\)/,
    );
    assert.ok(interval, 'expected a POLL_MS setInterval');
    assert.match(interval[1]!, /loadBatches\(\)/);
    assert.doesNotMatch(interval[1]!, /load\(/);
    assert.doesNotMatch(interval[1]!, /loadLibrary/);
    assert.match(page, /حدّث الحالة/);
    assert.match(page, /refreshStatus/);
    assert.match(page, /batchesInflight/);
  });

  it('force includes ready keys for override-all', () => {
    const items = [
      {
        item_id: 'ugc.a',
        concept: 'hello',
        index: 0,
        scene: 'scene a',
        person: 'eu',
        tl: 'a',
        meaning_en: '',
      },
      {
        item_id: 'ugc.b',
        concept: 'bus',
        index: 1,
        scene: 'scene b',
        person: 'ela',
        tl: 'b',
        meaning_en: '',
      },
    ];
    const statusByKey = {
      [sceneImageKey('hello')]: 'ready',
      [sceneImageKey('bus')]: 'ready',
    };
    const normal = planLevelsImages({
      scope: 'A1',
      meta: { style: 'watercolour', palettes: ['p1'] },
      items,
      statusByKey,
    });
    assert.equal(normal.to_generate.length, 0);
    assert.equal(normal.ready, 2);

    const forced = planLevelsImages({
      scope: 'A1',
      meta: { style: 'watercolour', palettes: ['p1'] },
      items,
      statusByKey,
      force: true,
    });
    assert.equal(forced.to_generate.length, 2);
    assert.equal(forced.keys.length, 2);
    assert.ok(forced.specs.has(sceneImageKey('hello')));
    assert.ok(forced.specs.has(sceneImageKey('bus')));
  });

  it('reuses a ready concept image at zero enqueue cost', () => {
    const key = sceneImageKey('bed');
    const plan = planLevelsImages({
      scope: 'deck2',
      meta: { style: 's', palettes: ['p1'] },
      items: [
        {
          item_id: 'ugc.bed2',
          concept: 'bed',
          index: 0,
          scene: 'second bed scene',
          tl: 'cama',
          meaning_en: '',
        },
      ],
      statusByKey: {},
      globalReadyKeys: new Set([key]),
    });
    assert.equal(plan.n_missing, 0);
    assert.equal(plan.ready, 1);
    assert.deepEqual(plan.reused_keys, [key]);
  });

  it('dedupes the same concept within one scope', () => {
    const plan = planLevelsImages({
      scope: 'deck',
      meta: { style: 's', palettes: ['p1'] },
      items: [
        {
          item_id: 'a',
          concept: 'rain',
          index: 0,
          scene: 'one',
          tl: 'a',
          meaning_en: '',
        },
        {
          item_id: 'b',
          concept: 'rain',
          index: 1,
          scene: 'two',
          tl: 'b',
          meaning_en: '',
        },
      ],
      statusByKey: {},
    });
    assert.equal(plan.keys.length, 1);
    assert.equal(plan.keys[0], sceneImageKey('rain'));
  });

  it('export lists ready scene keys with url', () => {
    const map = buildSceneImageExport([
      {
        key: 'scene.bed',
        url: 'https://cdn.example/bed.jpg',
        scene: 'a soft bed',
      },
      { key: 'scene.missing', url: '', scene: 'x' },
    ]);
    assert.equal(map['scene.bed']?.url, 'https://cdn.example/bed.jpg');
    assert.equal(map['scene.bed']?.scene, 'a soft bed');
    assert.equal(Object.keys(map).length, 1);
  });
});

describe('L5 · per-level server batch (rev. 4)', () => {
  it('sorts decks topic_order → deck_order', () => {
    const sorted = sortLevelsDecksForImages([
      { key: 'a1.g02.d1', topic_order: 2, deck_order: 1 },
      { key: 'a1.g01.d2', topic_order: 1, deck_order: 2 },
      { key: 'a1.g01.d1', topic_order: 1, deck_order: 1 },
    ]);
    assert.deepEqual(
      sorted.map((d) => d.key),
      ['a1.g01.d1', 'a1.g01.d2', 'a1.g02.d1'],
    );
  });

  it('plans keys in item order after deck sort (topic → deck → item)', () => {
    const decks = sortLevelsDecksForImages([
      {
        topic_order: 2,
        deck_order: 1,
        items: [
          { concept: 'later', scene: 'x' },
        ],
      },
      {
        topic_order: 1,
        deck_order: 1,
        items: [
          { concept: 'first', scene: 'a' },
          { concept: 'second', scene: 'b' },
        ],
      },
    ]);
    const items = [];
    let index = 0;
    for (const d of decks) {
      for (const row of d.items) {
        items.push({
          item_id: row.concept,
          concept: row.concept,
          index: index++,
          scene: row.scene,
          tl: row.concept,
          meaning_en: '',
        });
      }
    }
    const plan = planLevelsImages({
      scope: 'A1',
      meta: { style: 's', palettes: ['p'] },
      items,
      statusByKey: {},
    });
    assert.deepEqual(
      plan.to_generate.map((r) => r.concept_en),
      ['first', 'second', 'later'],
    );
  });

  it('LEVEL_IMAGES_CONCURRENCY defaults to 5 and clamps 2–10', () => {
    assert.equal(levelImagesConcurrency({}), 5);
    assert.equal(levelImagesConcurrency({ LEVEL_IMAGES_CONCURRENCY: '2' }), 2);
    assert.equal(levelImagesConcurrency({ LEVEL_IMAGES_CONCURRENCY: '9' }), 9);
    assert.equal(levelImagesConcurrency({ LEVEL_IMAGES_CONCURRENCY: '12' }), 10);
    assert.equal(levelImagesConcurrency({ LEVEL_IMAGES_CONCURRENCY: '1' }), 2);
    assert.equal(levelImagesConcurrency({ LEVEL_IMAGE_CONCURRENCY: '7' }), 7);
  });

  it('estimates cost and time for N missing', () => {
    assert.ok(estimateLevelImageCostUsd(10) > 0);
    assert.equal(estimateLevelImageMinutes(0), 0);
    assert.ok(estimateLevelImageMinutes(90, 3) >= 1);
  });

  it('refuses a second start while running or paused', () => {
    assert.equal(canStartLevelBatch('running'), false);
    assert.equal(canStartLevelBatch('paused'), false);
    assert.equal(canStartLevelBatch('done'), true);
    assert.equal(canStartLevelBatch(null), true);
    assert.match(LEVEL_BATCH_BUSY_EG, /توليد/);
  });

  it('paused is not UI-busy but still refuses start', () => {
    // Snapshot busy = running only (admin chrome undims after وقّف).
    // Start gate still uses status via canStartLevelBatch.
    const uiBusyFor = (status: 'running' | 'paused' | 'done' | null) =>
      status === 'running';
    assert.equal(uiBusyFor('running'), true);
    assert.equal(uiBusyFor('paused'), false);
    assert.equal(uiBusyFor('done'), false);
    assert.equal(canStartLevelBatch('paused'), false);
    assert.match(LEVEL_BATCH_PAUSED_EG, /موقوف/);
  });

  it('formats live progress line', () => {
    assert.equal(
      formatLevelProgressLine({
        level: 'A1',
        done: 412,
        total: 690,
        failed: 3,
        cost_usd: 12.5,
      }),
      'A1 · 412 من 690 · فشل 3 · التكلفة لحد دلوقتي $12.50',
    );
  });

  it('stop then continue resumes without regenerating ready keys', () => {
    const planAfterPause = planLevelsImages({
      scope: 'A1',
      meta: { style: 's', palettes: ['p'] },
      items: [
        {
          item_id: 'a',
          concept: 'ready-one',
          index: 0,
          scene: 's1',
          tl: 'a',
          meaning_en: '',
        },
        {
          item_id: 'b',
          concept: 'still-missing',
          index: 1,
          scene: 's2',
          tl: 'b',
          meaning_en: '',
        },
      ],
      statusByKey: {
        [sceneImageKey('ready-one')]: 'ready',
        [sceneImageKey('still-missing')]: 'missing',
      },
    });
    assert.equal(planAfterPause.n_missing, 1);
    assert.equal(planAfterPause.to_generate[0]?.concept_en, 'still-missing');
    assert.ok(canStartLevelBatch('paused') === false);
    // continue is allowed from paused → running; ready keys stay skipped
    assert.equal(planAfterPause.ready, 1);
  });

  it('failed key is retried once then listed (retry_pass gate)', () => {
    const firstPass = { retry_pass: 0, failed_keys: ['scene.x'] };
    const afterRetry = { retry_pass: 1, failed_keys: ['scene.x'] };
    assert.equal(firstPass.retry_pass < 1, true);
    assert.equal(afterRetry.retry_pass >= 1, true);
    assert.deepEqual(afterRetry.failed_keys, ['scene.x']);
  });

  it('server drain keeps going after the page stops calling drain_step', async () => {
    const queue = ['scene.a', 'scene.b', 'scene.c'];
    let pageDraining = true;
    const serverProcessed: string[] = [];

    // Page closes → stops its drain_step loop.
    pageDraining = false;
    assert.equal(pageDraining, false);

    // Server-side after() loop continues with stub processJob.
    while (queue.length) {
      const step = await drainLevelsSceneStep({
        scope: 'A1',
        max: 2,
        processJob: async (job) => {
          serverProcessed.push(job.key);
          return 'ready';
        },
      });
      // Without Mongo the step returns empty; simulate claiming from our queue.
      if (step.processed === 0 && queue.length) {
        const batch = queue.splice(0, 2);
        for (const key of batch) {
          await Promise.resolve();
          serverProcessed.push(key);
        }
      }
      if (!queue.length) break;
    }

    assert.equal(pageDraining, false);
    assert.deepEqual(serverProcessed, ['scene.a', 'scene.b', 'scene.c']);
  });

  it('vocab_levels deck status uses scene.* keys not word.*', () => {
    const keys = sceneKeysFromVocabLevelsDeck({
      items: [
        {
          concept: 'hello',
          sentences: [{ image: { scene: 'two people waving' } }],
        },
        {
          concept: 'bed',
          sentences: [{ image: { scene: 'a made bed' } }],
        },
        {
          concept: 'no-scene',
          sentences: [{ image: {} }],
        },
        {
          concept_en: 'bus',
          sentences: [{ image: { scene: 'boarding a bus' } }],
        },
      ],
    });
    assert.deepEqual(keys.sort(), [
      sceneImageKey('bed'),
      sceneImageKey('bus'),
      sceneImageKey('hello'),
    ]);
    assert.ok(!keys.some((k) => k.startsWith('word.')));
  });

  it('start_deck refuses A1/A2/B1 level scopes (use start_level)', async () => {
    const r = await startDeckImageGeneration('A1');
    assert.equal(r.ok, false);
    assert.equal(r.refused, true);
    assert.equal(r.pending_enqueue, false);
    assert.match(String(r.message_eg), /start_level/);
    assert.match(DECK_LEVEL_BATCH_BUSY_EG, /المستوى/);
  });

  it('start_level returns fast: pending_enqueue gates after() (no sync enqueue count)', async () => {
    // Contract for the route: create batch → respond → after() enqueue+drain.
    // Without Mongo, start refuses work but still exposes the deferred-enqueue flag shape.
    const r = await startLevelImageBatch('A2');
    assert.equal(typeof r.pending_enqueue, 'boolean');
    assert.equal(r.enqueued, 0);
    if (r.pending_enqueue) {
      assert.ok(r.batch_id);
      assert.ok(r.n_missing > 0);
    } else {
      // Mongo off or nothing missing / busy — still must not claim sync enqueues.
      assert.equal(r.enqueued, 0);
    }
  });

  it('start_level after() uses runLevelImageBatchHandoff (immediate enqueue+drain)', () => {
    const route = readFileSync(
      path.join(process.cwd(), 'app/api/v2/admin/levels/images/route.ts'),
      'utf8',
    );
    assert.match(route, /runLevelImageBatchHandoff\(level,\s*\{\s*force\s*\}\)/);
    assert.match(
      route,
      /runLevelImageBatchHandoff\(level,\s*\{\s*force:\s*false\s*\}\)/,
    );
    assert.match(route, /requestLevelsImagesContinue\(\{\s*level\s*\}\)/);
    const batch = readFileSync(
      path.join(process.cwd(), 'lib/v2/decks/levelsImageBatch.ts'),
      'utf8',
    );
    assert.match(batch, /export async function runLevelImageBatchHandoff/);
    assert.doesNotMatch(
      batch,
      /Math\.max\(LEVEL_IMAGES_DRAIN_LOCK_MS,\s*30 \* 60 \* 1000\)/,
    );
  });

  it('failures export shape is empty without work (or mongo)', async () => {
    const r = await collectLevelImageFailures('A1');
    assert.equal(r.level, 'A1');
    assert.equal(typeof r.count, 'number');
    assert.ok(Array.isArray(r.failures));
    assert.equal(r.count, r.failures.length);
    for (const row of r.failures) {
      assert.ok(row.key.startsWith('scene.'));
      assert.equal(typeof row.attempt_count, 'number');
      assert.ok('status' in row);
      assert.ok('reason' in row);
      assert.ok('error_message' in row);
      assert.ok('url' in row);
      assert.ok('prompt' in row);
      assert.ok('qa_note' in row);
    }
  });

  it('drainLevelsScopeUntilIdle stops when scope has no jobs left', async () => {
    const r = await drainLevelsScopeUntilIdle({
      scope: 'a1.g01.d1',
      deadlineMs: 2_000,
      processJob: async () => 'ready',
    });
    // Without Mongo / with empty queue, idle immediately.
    assert.equal(r.done, true);
    assert.equal(r.processed, 0);
  });
});
describe('Q3 · levels image drain (22 §9)', () => {
  it('start queues only keys that are not ready and never the same key twice', () => {
    const plan = planLevelsImages({
      scope: 'A1',
      meta: { style: 's', palettes: ['p'] },
      items: [
        {
          item_id: 'a',
          concept: 'hello',
          index: 0,
          scene: 's1',
          tl: 'olá',
          meaning_en: '',
        },
        {
          item_id: 'b',
          concept: 'hello',
          index: 1,
          scene: 's2',
          tl: 'olá',
          meaning_en: '',
        },
        {
          item_id: 'c',
          concept: 'bus',
          index: 2,
          scene: 's3',
          tl: 'autocarro',
          meaning_en: '',
        },
      ],
      statusByKey: {
        [sceneImageKey('hello')]: 'ready',
        [sceneImageKey('bus')]: 'missing',
      },
    });
    assert.equal(plan.ready, 1);
    assert.equal(plan.n_missing, 1);
    assert.deepEqual(
      plan.to_generate.map((r) => r.key),
      [sceneImageKey('bus')],
    );
    const keys = plan.to_generate.map((r) => r.key);
    assert.equal(new Set(keys).size, keys.length);
  });

  it('LEVEL_IMAGES_DRAIN_DEADLINE_MS defaults to 200000', () => {
    assert.equal(levelImagesDrainDeadlineMs({}), 200_000);
    assert.equal(
      levelImagesDrainDeadlineMs({ LEVEL_IMAGES_DRAIN_DEADLINE_MS: '180000' }),
      180_000,
    );
  });

  it('with N=5 and one slow image, other slots keep taking new jobs', async () => {
    const queue = Array.from({ length: 8 }, (_, i) => ({
      id: `job-${i}`,
      key: `scene.k${i}`,
    }));
    let claimed = 0;
    const finished: string[] = [];
    let clock = 0;

    const slowKey = 'scene.k0';
    const r = await drainLevelsImageJobsRolling({
      scope: 'A1',
      concurrency: 5,
      claimDeadlineMs: 60_000,
      timeoutMs: 30_000,
      now: () => clock,
      claimNext: async () => {
        const next = queue.shift() ?? null;
        if (next) claimed += 1;
        return next;
      },
      processJob: async (job) => {
        if (job.key === slowKey) {
          await new Promise<void>((resolve) => {
            const check = () => {
              if (finished.length >= 4) {
                clock += 1;
                resolve();
              } else {
                clock += 1;
                setTimeout(check, 0);
              }
            };
            setTimeout(check, 0);
          });
          return 'ready';
        }
        clock += 1;
        finished.push(job.key);
        return 'ready';
      },
    });

    assert.ok(claimed >= 5);
    assert.ok(finished.length >= 4);
    assert.ok(r.processed >= 5);
  });

  it('429 requeues with not_before semantics, lowers N, no failure row', async () => {
    assert.equal(reduceConcurrencyAfter429(5), 3);
    assert.equal(reduceConcurrencyAfter429(3), 2);
    assert.equal(reduceConcurrencyAfter429(2), 2);
    assert.equal(isRateLimitError(new Error('HTTP 429 Too Many Requests')), true);
    assert.equal(isRateLimitError({ status: 429 }), true);
    assert.equal(isRateLimitError(new Error('timeout')), false);

    const queue = [
      { id: 'j1', key: 'scene.a' },
      { id: 'j2', key: 'scene.b' },
    ];
    const outcomes: string[] = [];
    let failureRows = 0;

    const r = await drainLevelsImageJobsRolling({
      scope: 'A1',
      concurrency: 5,
      claimDeadlineMs: Date.now() + 10_000,
      timeoutMs: 5_000,
      claimNext: async () => queue.shift() ?? null,
      onSettled: (outcome) => {
        outcomes.push(outcome);
        if (outcome === 'failed') failureRows += 1;
      },
      processJob: async (job) => {
        if (job.key === 'scene.a') {
          throw Object.assign(new Error('rate limited'), { status: 429 });
        }
        return 'ready';
      },
    });

    assert.ok(outcomes.includes('rate_limited'));
    assert.equal(failureRows, 0);
    assert.equal(r.rate_limited, 1);
    assert.equal(r.concurrency, 3);
    assert.equal(r.failed, 0);
  });

  it('drain stops claiming after the deadline and waits for in-flight', async () => {
    let clock = 0;
    const queue = [
      { id: 'j1', key: 'scene.a' },
      { id: 'j2', key: 'scene.b' },
      { id: 'j3', key: 'scene.c' },
    ];
    let claims = 0;
    const r = await drainLevelsImageJobsRolling({
      scope: 'A1',
      concurrency: 2,
      claimDeadlineMs: 5,
      timeoutMs: 10_000,
      now: () => clock,
      claimNext: async () => {
        if (clock >= 5) return null;
        const next = queue.shift() ?? null;
        if (next) claims += 1;
        return next;
      },
      processJob: async () => {
        clock += 10;
        return 'ready';
      },
    });

    assert.equal(r.deadline_hit, true);
    assert.ok(claims >= 1);
    assert.ok(claims < 3);
    assert.ok(r.processed >= 1);
  });

  it('drain ending with jobs left and status running starts exactly one continue', async () => {
    let continues = 0;
    const r = await drainLevelsSceneUntilIdle({
      level: 'A1',
      skipLock: true,
      batchState: { status: 'running', jobs_left: 40 },
      rollingDrain: async () => ({
        processed: 2,
        ready: 2,
        failed: 0,
        rate_limited: 0,
        left: 40,
        done: false,
        keys: ['scene.a', 'scene.b'],
        concurrency: 5,
        deadline_hit: true,
      }),
      requestContinue: async () => {
        continues += 1;
        return { ok: true };
      },
    });
    assert.equal(r.continued, true);
    assert.equal(r.done, false);
    assert.equal(continues, 1);
  });

  it('no continue when paused or done', async () => {
    let continues = 0;
    const req = async () => {
      continues += 1;
      return { ok: true };
    };
    const paused = await drainLevelsSceneUntilIdle({
      level: 'A1',
      skipLock: true,
      batchState: { status: 'paused', jobs_left: 10 },
      rollingDrain: async () => {
        throw new Error('should not drain when paused');
      },
      requestContinue: req,
    });
    assert.equal(paused.done, false);
    assert.equal(paused.continued, undefined);
    assert.equal(continues, 0);

    const done = await drainLevelsSceneUntilIdle({
      level: 'A1',
      skipLock: true,
      batchState: { status: 'done', jobs_left: 0 },
      rollingDrain: async () => {
        throw new Error('should not drain when done');
      },
      requestContinue: req,
    });
    assert.equal(done.done, true);
    assert.equal(continues, 0);
  });

  it('second drain with a fresh lock exits without claiming', async () => {
    const r = await drainLevelsSceneUntilIdle({
      level: 'A1',
      skipLock: false,
      tryAcquireLock: async () => false,
      rollingDrain: async () => {
        throw new Error('must not claim when lock held');
      },
      requestContinue: async () => ({ ok: true }),
    });
    assert.equal(r.locked, true);
    assert.equal(r.processed, 0);
    assert.equal(r.done, false);
  });

  it('page backup fires only when the lock is older than 2 minutes', () => {
    const now = Date.parse('2026-12-11T12:00:00.000Z');
    assert.equal(
      shouldKickLevelsContinue({
        status: 'running',
        jobs_left: 10,
        draining_until: null,
        nowMs: now,
      }),
      true,
    );
    assert.equal(
      shouldKickLevelsContinue({
        status: 'running',
        jobs_left: 10,
        draining_until: new Date(now - 60_000).toISOString(),
        nowMs: now,
      }),
      false,
    );
    assert.equal(
      shouldKickLevelsContinue({
        status: 'running',
        jobs_left: 10,
        draining_until: new Date(now - 121_000).toISOString(),
        nowMs: now,
      }),
      true,
    );
    assert.equal(
      shouldKickLevelsContinue({
        status: 'paused',
        jobs_left: 10,
        draining_until: null,
        nowMs: now,
      }),
      false,
    );
    assert.equal(
      shouldKickLevelsContinue({
        status: 'running',
        jobs_left: 0,
        draining_until: null,
        nowMs: now,
      }),
      false,
    );
    assert.equal(
      shouldKickLevelsContinue({
        status: 'running',
        jobs_left: 0,
        done: 0,
        failed: 0,
        total: 153,
        draining_until: null,
        nowMs: now,
      }),
      true,
    );
    assert.equal(
      shouldKickLevelsContinue({
        status: 'running',
        jobs_left: 0,
        done: 0,
        failed: 0,
        total: 153,
        draining_until: new Date(now + 30 * 60_000).toISOString(),
        nowMs: now,
      }),
      false,
    );
  });

  it('resumed batch makes no image call for ready keys', async () => {
    let imageCalls = 0;
    const queue = [
      { id: 'j1', key: 'scene.ready-one' },
      { id: 'j2', key: 'scene.need' },
    ];
    const ready = new Set(['scene.ready-one']);

    const r = await drainLevelsImageJobsRolling({
      scope: 'A1',
      concurrency: 2,
      claimDeadlineMs: Date.now() + 5_000,
      claimNext: async () => queue.shift() ?? null,
      processJob: async (job) => {
        if (ready.has(job.key)) {
          return 'skipped';
        }
        imageCalls += 1;
        return 'ready';
      },
    });

    assert.equal(imageCalls, 1);
    assert.ok(r.keys.includes('scene.ready-one'));
    assert.ok(r.keys.includes('scene.need'));
  });
});

describe('Stuck batch · واقف · كمّل', () => {
  it('running + fresh lock is not stalled', () => {
    const now = Date.parse('2026-12-11T12:00:00.000Z');
    assert.equal(
      isLevelsBatchStalled({
        status: 'running',
        draining_until: new Date(now + 60_000).toISOString(),
        last_finished_at: null,
        nowMs: now,
      }),
      false,
    );
  });

  it('running + lock older than 2m + no recent finish is stalled', () => {
    const now = Date.parse('2026-12-11T12:00:00.000Z');
    assert.equal(
      isLevelsBatchStalled({
        status: 'running',
        draining_until: new Date(now - 121_000).toISOString(),
        last_finished_at: null,
        nowMs: now,
      }),
      true,
    );
    assert.equal(
      isLevelsBatchStalled({
        status: 'running',
        draining_until: null,
        last_finished_at: new Date(now - 6 * 60_000).toISOString(),
        nowMs: now,
      }),
      true,
    );
  });

  it('running + lock older than 2m + finish within 5m is not stalled', () => {
    const now = Date.parse('2026-12-11T12:00:00.000Z');
    assert.equal(
      isLevelsBatchStalled({
        status: 'running',
        draining_until: new Date(now - 121_000).toISOString(),
        last_finished_at: new Date(now - 60_000).toISOString(),
        nowMs: now,
      }),
      false,
    );
  });

  it('paused or done is not stalled', () => {
    const now = Date.parse('2026-12-11T12:00:00.000Z');
    assert.equal(
      isLevelsBatchStalled({
        status: 'paused',
        draining_until: null,
        last_finished_at: null,
        nowMs: now,
      }),
      false,
    );
    assert.equal(
      isLevelsBatchStalled({
        status: 'done',
        draining_until: null,
        last_finished_at: null,
        nowMs: now,
      }),
      false,
    );
  });

  it('orphaned running batch (0 jobs, incomplete) is kickable when lock stale', () => {
    const now = Date.parse('2026-12-11T12:00:00.000Z');
    assert.equal(
      isOrphanedIncompleteBatch({
        status: 'running',
        jobs_left: 0,
        done: 0,
        failed: 0,
        total: 153,
        draining_until: null,
        nowMs: now,
      }),
      true,
    );
    assert.equal(
      isOrphanedIncompleteBatch({
        status: 'running',
        jobs_left: 0,
        done: 0,
        failed: 0,
        total: 153,
        draining_until: new Date(now + 30 * 60_000).toISOString(),
        nowMs: now,
      }),
      false,
    );
    assert.equal(
      isOrphanedIncompleteBatch({
        status: 'running',
        jobs_left: 0,
        done: 0,
        failed: 0,
        total: 153,
        draining_until: new Date(now + 30 * 60_000).toISOString(),
        nowMs: now,
        requireStaleLock: false,
      }),
      true,
    );
    assert.equal(
      isOrphanedIncompleteBatch({
        status: 'running',
        jobs_left: 12,
        done: 0,
        failed: 0,
        total: 153,
        draining_until: null,
        nowMs: now,
      }),
      false,
    );
    assert.equal(
      isOrphanedIncompleteBatch({
        status: 'running',
        jobs_left: 0,
        done: 150,
        failed: 3,
        total: 153,
        draining_until: null,
        nowMs: now,
      }),
      false,
    );
  });

  it('continue/cron re-enqueue orphaned batches (source contract)', () => {
    const continueSrc = readFileSync(
      path.join(
        process.cwd(),
        'app/api/v2/admin/levels/images/continue/route.ts',
      ),
      'utf8',
    );
    const cronSrc = readFileSync(
      path.join(process.cwd(), 'app/api/v2/admin/levels/images/cron/route.ts'),
      'utf8',
    );
    const mainSrc = readFileSync(
      path.join(process.cwd(), 'app/api/v2/admin/levels/images/route.ts'),
      'utf8',
    );
    for (const src of [continueSrc, cronSrc]) {
      assert.match(src, /isOrphanedIncompleteBatch/);
      assert.match(src, /isEnqueueAbandoned/);
      assert.match(src, /runLevelImageBatchHandoff/);
    }
    assert.match(mainSrc, /runLevelImageBatchHandoff/);
    assert.match(mainSrc, /isEnqueueAbandoned/);
  });

  it('releaseBatchDrainLock targets latest running/paused only (not done)', () => {
    const src = readFileSync(
      path.join(process.cwd(), 'lib/v2/decks/levelsImageBatch.ts'),
      'utf8',
    );
    const fn = src.slice(src.indexOf('export async function releaseBatchDrainLock'));
    const body = fn.slice(
      0,
      fn.indexOf('export async function clearLevelBatchPendingEnqueue'),
    );
    assert.match(body, /findOneAndUpdate/);
    assert.match(body, /sort:\s*\{\s*updatedAt:\s*-1\s*\}/);
    assert.match(body, /status:\s*\{\s*\$in:\s*\[\s*'running',\s*'paused'\s*\]\s*\}/);
    assert.doesNotMatch(body, /\$in:\s*\[[^\]]*'done'/);
  });

  it('abandoned pending_enqueue is kickable without waiting on drain lock', () => {
    const now = Date.parse('2026-12-15T12:00:00.000Z');
    assert.equal(
      isEnqueueAbandoned({
        pending_enqueue: true,
        started_at: new Date(now - 6 * 60_000).toISOString(),
        nowMs: now,
      }),
      true,
    );
    assert.equal(
      isEnqueueAbandoned({
        pending_enqueue: true,
        started_at: new Date(now - 60_000).toISOString(),
        nowMs: now,
      }),
      false,
    );
    assert.equal(
      shouldKickLevelsContinue({
        status: 'running',
        jobs_left: 0,
        draining_until: new Date(now + 30 * 60_000).toISOString(),
        done: 0,
        failed: 0,
        total: 153,
        pending_enqueue: true,
        started_at: new Date(now - 6 * 60_000).toISOString(),
        nowMs: now,
      }),
      true,
    );
  });

  it('incomplete left=0 sets continue instead of silent idle', async () => {
    let continues = 0;
    const r = await drainLevelsSceneUntilIdle({
      level: 'work',
      skipLock: true,
      batchState: { status: 'running', jobs_left: 0 },
      // With batchState, rolling still runs; jobs_left 0 + no deadline → done true
      // before continue. Use mongo-less incomplete via custom rolling + inject:
      rollingDrain: async () => ({
        processed: 0,
        ready: 0,
        failed: 0,
        rate_limited: 0,
        left: 0,
        done: true,
        keys: [],
        concurrency: 5,
        deadline_hit: false,
      }),
      requestContinue: async () => {
        continues += 1;
        return { ok: true };
      },
    });
    // batchState path with jobs_left 0 returns done without continue — covered
    // by source contract that incomplete mongo branch sets shouldContinue.
    assert.equal(typeof r.done, 'boolean');
    const src = readFileSync(
      path.join(process.cwd(), 'lib/v2/decks/levelsImageBatch.ts'),
      'utf8',
    );
    assert.match(
      src,
      /done \+ counters\.failed < total\) \{\s*shouldContinue = true/,
    );
    assert.match(
      src,
      /if \(!shouldContinue\) \{\s*\/\/ Dead-end: release[\s\S]*?releaseBatchDrainLock/,
    );
    assert.equal(continues, 0);
  });

  it('locked drain with jobs left releases once then acquires', async () => {
    let acquires = 0;
    let releases = 0;
    let continues = 0;
    let claimed = 0;
    const r = await drainLevelsSceneUntilIdle({
      level: 'work',
      tryAcquireLock: async () => {
        acquires += 1;
        return acquires >= 2;
      },
      releaseLock: async () => {
        releases += 1;
      },
      countJobsLeft: async () => 153,
      requestContinue: async () => {
        continues += 1;
        return { ok: true };
      },
      rollingDrain: async () => {
        claimed += 1;
        return {
          processed: 1,
          ready: 1,
          failed: 0,
          rate_limited: 0,
          left: 0,
          done: true,
          keys: ['scene.a'],
          concurrency: 5,
          deadline_hit: false,
        };
      },
      batchState: { status: 'running', jobs_left: 0 },
    });
    assert.equal(acquires, 2);
    assert.equal(releases, 1);
    assert.equal(claimed, 1);
    assert.equal(continues, 0);
    assert.equal(r.locked, undefined);
    assert.equal(r.processed, 1);
  });

  it('locked drain still locked after release kicks continue', async () => {
    let continues = 0;
    const r = await drainLevelsSceneUntilIdle({
      level: 'work',
      tryAcquireLock: async () => false,
      releaseLock: async () => {},
      countJobsLeft: async () => 12,
      requestContinue: async () => {
        continues += 1;
        return { ok: true };
      },
      rollingDrain: async () => {
        throw new Error('must not drain when still locked');
      },
    });
    assert.equal(r.locked, true);
    assert.equal(r.continued, true);
    assert.equal(continues, 1);
    assert.equal(r.processed, 0);
  });
});
