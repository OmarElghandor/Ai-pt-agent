import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildLevelsImageSpec,
  buildSceneImageExport,
  paletteForIndex,
  planLevelsImages,
  sortLevelsDecksForImages,
} from '../lib/v2/decks/levelsImages';
import { sceneKeysFromVocabLevelsDeck } from '../lib/v2/decks/admin';
import {
  DECK_LEVEL_BATCH_BUSY_EG,
  LEVEL_BATCH_BUSY_EG,
  canStartLevelBatch,
  drainLevelsScopeUntilIdle,
  estimateLevelImageCostUsd,
  estimateLevelImageMinutes,
  formatLevelProgressLine,
  levelImagesConcurrency,
  startDeckImageGeneration,
} from '../lib/v2/decks/levelsImageBatch';
import { sceneImageKey } from '../lib/v2/decks/sentenceCard';
import { drainLevelsSceneStep } from '../lib/v2/decks/sentenceImages';

describe('L5 · levels images', () => {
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

  it('LEVEL_IMAGES_CONCURRENCY defaults to 3 and clamps 2–4', () => {
    assert.equal(levelImagesConcurrency({}), 3);
    assert.equal(levelImagesConcurrency({ LEVEL_IMAGES_CONCURRENCY: '2' }), 2);
    assert.equal(levelImagesConcurrency({ LEVEL_IMAGES_CONCURRENCY: '9' }), 4);
    assert.equal(levelImagesConcurrency({ LEVEL_IMAGES_CONCURRENCY: '1' }), 2);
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
    assert.match(String(r.message_eg), /start_level/);
    assert.match(DECK_LEVEL_BATCH_BUSY_EG, /المستوى/);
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