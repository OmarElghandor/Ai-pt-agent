import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  WORK_DECK_DRAIN_STEP_MAX,
  WORK_DECK_SENTENCE_QUALITY,
  STALE_GENERATING_MS,
  buildSentenceImageSpec,
  isStaleGenerating,
  needsSentenceImageGenerate,
  planDrainStep,
  planSentenceImages,
  selectEnqueueKeys,
  type SentenceImageDeckItem,
} from '../lib/v2/decks/sentenceImages';
import {
  buildSentenceCardFace,
  sentenceImageKey,
  workDeckConceptFor,
} from '../lib/v2/decks/sentenceCard';
import { customDeckImageModelId } from '../lib/v2/decks/images';
import {
  deckEntryFromRow,
  deckHasSentenceCards,
  deckMissingConceptEn,
  type DeckListEntry,
  type WorkDeckJsonItem,
} from '../lib/v2/decks/importWorkDeck';

/**
 * Simplified §2.6b · stubbed sentence-image planner / drain (never calls an image API).
 */

const MODEL = 'gpt-image-2.5-flare-2026-09-08';

/** Import-shaped deck list entries (what Mongo stores after import). */
function sampleDeckEntries(): DeckListEntry[] {
  const rows: Array<{ item_id: string; row: WorkDeckJsonItem }> = [
    {
      item_id: 'ugc.pt.verb.apertar',
      row: {
        group: 'verbs',
        tl: 'apertar',
        pos: 'verb',
        ar: 'يربط',
        concept_en: 'tighten',
        priority: 'essential',
        target: 'produce',
        survival: false,
        sentences: [
          {
            tl: 'Eu aperto bem o parafuso.',
            ar: 'بأربط السداية كويس.',
            highlight: 'aperto',
          },
          {
            tl: 'Nós apertámos tudo.',
            ar: 'ربطنا كل حاجة.',
            highlight: 'apertámos',
          },
        ],
      },
    },
    {
      item_id: 'ugc.pt.phrase.nao_percebi',
      row: {
        group: 'class',
        tl: 'Não percebi.',
        pos: 'phrase',
        ar: 'لم أفهم',
        concept_en: 'didnt_understand',
        priority: 'essential',
        target: 'produce',
        survival: true,
        sentences: [
          { tl: 'Não percebi.', ar: 'مافهمتش.', highlight: 'percebi' },
          {
            tl: 'Não percebi bem.',
            ar: 'مافهمتش كويس.',
            highlight: 'percebi',
          },
        ],
      },
    },
    {
      // Core-matched style: item_id is core, concept_en still from JSON.
      item_id: 'verb.fazer',
      row: {
        group: 'verbs',
        tl: 'fazer',
        pos: 'verb',
        ar: 'يعمل',
        concept_en: 'to_do',
        priority: 'essential',
        target: 'produce',
        survival: false,
        sentences: [
          { tl: 'Eu faço isto.', ar: 'بعمل ده.', highlight: 'faço' },
          { tl: 'Nós fizemos.', ar: 'عملنا.', highlight: 'fizemos' },
        ],
      },
    },
  ];
  return rows.map(({ item_id, row }) => deckEntryFromRow(item_id, row));
}

/** Map import-shaped entries → planner items via the shared resolver. */
function itemsFromDeckEntries(
  entries: DeckListEntry[],
  metaById?: Map<string, { concept_en?: string }>,
): SentenceImageDeckItem[] {
  const out: SentenceImageDeckItem[] = [];
  for (const entry of entries) {
    const concept = workDeckConceptFor(entry, metaById?.get(entry.item_id));
    if (!concept) continue;
    const sentences = (entry.sentences ?? [])
      .filter((s) => s?.tl)
      .map((s) => ({ tl: s.tl, ar: s.ar ?? '' }));
    if (sentences.length === 0) continue;
    out.push({
      item_id: entry.item_id,
      concept_en: concept,
      lemma: entry.tl,
      pos: entry.pos,
      sentences,
    });
  }
  return out;
}

function sampleItems(): SentenceImageDeckItem[] {
  return itemsFromDeckEntries(sampleDeckEntries());
}

describe('§2.6b · work deck sentence images (stubbed)', () => {
  it('deckEntryFromRow writes concept_en/tl/pos like import', () => {
    const entries = sampleDeckEntries();
    for (const e of entries) {
      assert.ok(e.concept_en);
      assert.ok(e.tl);
      assert.ok(e.pos);
      assert.ok(Array.isArray(e.sentences) && e.sentences.length === 2);
    }
    const core = entries.find((e) => e.item_id === 'verb.fazer')!;
    assert.equal(core.concept_en, 'to_do');
    assert.equal(core.tl, 'fazer');
  });

  it('legacy entry without concept_en is skipped unless meta/tl resolves', () => {
    const legacy: DeckListEntry = {
      item_id: 'verb.fazer',
      group: 'verbs',
      concept_en: '',
      tl: '',
      pos: 'verb',
      sentences: [
        { tl: 'Eu faço isto.', ar: 'بعمل ده.', highlight: 'faço' },
        { tl: 'Nós fizemos.', ar: 'عملنا.', highlight: 'fizemos' },
      ],
    };
    assert.equal(workDeckConceptFor(legacy), '');
    assert.equal(itemsFromDeckEntries([legacy]).length, 0);

    const viaMeta = workDeckConceptFor(legacy, { concept_en: 'to_do' });
    assert.equal(viaMeta, 'to_do');

    const viaTl: DeckListEntry = { ...legacy, tl: 'fazer' };
    assert.equal(workDeckConceptFor(viaTl), 'fazer');
  });

  it('planner and card session return the same key for a core-matched item', () => {
    const entry = sampleDeckEntries().find((e) => e.item_id === 'verb.fazer')!;
    // No hand-stuffed planner concept — resolve like loader + session.
    const concept = workDeckConceptFor(entry);
    assert.equal(concept, 'to_do');

    const plannerItems = itemsFromDeckEntries([entry]);
    const plan = planSentenceImages({
      deck_id: 'deck1',
      mode: 'all',
      items: plannerItems,
      statusByKey: {},
      model: MODEL,
    });
    const plannedKey = plan.keys.find((k) => k.endsWith('.1'));
    assert.equal(plannedKey, sentenceImageKey(concept, 1));

    const face = buildSentenceCardFace({
      lemma: entry.tl,
      concept_en: concept,
      sentences: entry.sentences!,
      last_sentence_index: null,
      target: 'produce',
      stage: 1,
      review_count: 0,
    });
    assert.ok(face);
    assert.equal(face!.image_key, plannedKey);
    // Must not fall back to lemma «fazer» (old session bug for core matches).
    assert.notEqual(face!.image_key, sentenceImageKey('fazer', 1));
  });

  it('ready keys are not in N / not enqueued', () => {
    const items = sampleItems();
    const k1 = sentenceImageKey('tighten', 1);
    const k2 = sentenceImageKey('tighten', 2);
    const plan = planSentenceImages({
      deck_id: 'deck1',
      mode: 'all',
      items,
      statusByKey: { [k1]: 'ready', [k2]: 'ready' },
      model: MODEL,
      daily_cap_left: 0,
    });
    assert.ok(!plan.keys.includes(k1));
    assert.ok(!plan.keys.includes(k2));
    assert.ok(plan.reused.some((r) => r.key === k1));
    assert.equal(needsSentenceImageGenerate('ready', false), false);
    const sel = selectEnqueueKeys({ plan });
    assert.ok(!sel.keys.includes(k1));
    assert.ok(!sel.keys.includes(k2));
  });

  it('failed + blocked + stale generating are in N; fresh generating is not', () => {
    const items = sampleItems();
    const failKey = sentenceImageKey('tighten', 1);
    const blockedKey = sentenceImageKey('tighten', 2);
    const staleKey = sentenceImageKey('didnt_understand', 1);
    const freshKey = sentenceImageKey('didnt_understand', 2);
    const now = Date.now();
    assert.equal(isStaleGenerating(now - STALE_GENERATING_MS, now), true);
    assert.equal(isStaleGenerating(now - 60_000, now), false);

    const plan = planSentenceImages({
      deck_id: 'deck1',
      mode: 'all',
      items,
      statusByKey: {
        [failKey]: 'failed',
        [blockedKey]: 'blocked',
        [staleKey]: 'generating',
        [freshKey]: 'generating',
      },
      generatingStartedAtByKey: {
        [staleKey]: now - STALE_GENERATING_MS - 1,
        [freshKey]: now - 30_000,
      },
      nowMs: now,
      model: MODEL,
    });
    assert.ok(plan.keys.includes(failKey));
    assert.ok(plan.keys.includes(blockedKey));
    assert.ok(plan.keys.includes(staleKey));
    assert.ok(!plan.keys.includes(freshKey));
    assert.ok(plan.skipped_generating.some((s) => s.key === freshKey));
    assert.equal(needsSentenceImageGenerate('failed', false), true);
    assert.equal(needsSentenceImageGenerate('blocked', false), true);
    assert.equal(needsSentenceImageGenerate('generating', true), true);
    assert.equal(needsSentenceImageGenerate('generating', false), false);
  });

  it('mode all counts both .1 and .2 together', () => {
    const items = sampleItems();
    const plan = planSentenceImages({
      deck_id: 'deck1',
      mode: 'all',
      items,
      statusByKey: {},
      model: MODEL,
    });
    assert.equal(plan.keys.length, 6);
    assert.ok(plan.keys.some((k) => k.endsWith('.1')));
    assert.ok(plan.keys.some((k) => k.endsWith('.2')));
    assert.equal(plan.counts.n_missing, 6);
    assert.equal(plan.counts.n1, 3);
    assert.equal(plan.counts.n2, 3);
  });

  it('flagged stays out of N', () => {
    const items = sampleItems();
    const k = sentenceImageKey('tighten', 1);
    const plan = planSentenceImages({
      deck_id: 'deck1',
      mode: 'all',
      items,
      statusByKey: { [k]: 'flagged' },
      model: MODEL,
    });
    assert.ok(plan.skipped_flagged.some((s) => s.key === k));
    assert.ok(!plan.keys.includes(k));
    assert.equal(needsSentenceImageGenerate('flagged', false), false);
  });

  it('mode all ignores daily cap and job_active gates', () => {
    const items = sampleItems();
    const plan = planSentenceImages({
      deck_id: 'deck1',
      mode: 'all',
      items,
      statusByKey: {},
      model: MODEL,
      daily_cap_left: 1,
      job_active: true,
    });
    const sel = selectEnqueueKeys({ plan });
    assert.equal(sel.keys.length, 6);
    assert.notEqual(sel.reason, 'job_active');
    assert.notEqual(sel.reason, 'needs_confirm_over_cap');
    assert.equal(sel.paused_at_cap, false);
  });

  it('deckHasSentenceCards / deckMissingConceptEn trigger import', () => {
    assert.equal(deckHasSentenceCards({ items: [] }), false);
    assert.equal(
      deckHasSentenceCards({ items: [{ sentences: [] }] }),
      false,
    );
    assert.equal(
      deckHasSentenceCards({
        items: [{ sentences: [{ tl: 'x' }] }],
      }),
      true,
    );
    assert.equal(
      deckMissingConceptEn({
        items: [{ sentences: [{ tl: 'x' }], concept_en: '' }],
      }),
      true,
    );
    assert.equal(
      deckMissingConceptEn({
        items: [{ sentences: [{ tl: 'x' }], concept_en: 'to_do' }],
      }),
      false,
    );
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
  });

  it('drain_step source runs jobs in parallel with timeout + left queued+running + reclaim', async () => {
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
    assert.match(src, /workDeckConceptFor/);
  });

  it('admin route: generate_missing reimports missing concept_en; drain_step only', async () => {
    const fs = await import('node:fs');
    const route = fs.readFileSync(
      new URL(
        '../app/api/v2/admin/work-deck/images/route.ts',
        import.meta.url,
      ),
      'utf8',
    );
    assert.match(route, /generate_missing/);
    assert.match(route, /drain_step/);
    assert.match(route, /loadBundledWorkDeck/);
    assert.match(route, /deckMissingConceptEn/);
    assert.match(route, /workDeckConceptFor/);
    assert.match(route, /healWorkDeckImageRefs/);
    assert.match(route, /cancelWorkDeckWordImageJobs/);
    assert.match(route, /mode: 'all'/);
    assert.doesNotMatch(route, /confirm_over_cap/);
    assert.doesNotMatch(route, /force:/);
    assert.doesNotMatch(route, /pauseWorkDeckSentenceJobs/);
    assert.doesNotMatch(route, /retry_failed/);
    assert.doesNotMatch(route, /void drainDeckImageJobs/);
    assert.ok(!route.includes('drainImages'));
  });

  it('call uses the deck model at medium quality', () => {
    const items = sampleItems();
    const prev = process.env.CUSTOM_DECK_IMAGE_MODEL;
    process.env.CUSTOM_DECK_IMAGE_MODEL = MODEL;
    try {
      const plan = planSentenceImages({
        deck_id: 'deck1',
        mode: 'all',
        items,
        statusByKey: {},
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

  it('bundled JSON import + tracing includes are wired', async () => {
    const fs = await import('node:fs');
    const importSrc = fs.readFileSync(
      new URL('../lib/v2/decks/importWorkDeck.ts', import.meta.url),
      'utf8',
    );
    assert.match(importSrc, /loadBundledWorkDeck/);
    assert.match(importSrc, /pt-PT\.deck\.everyday-actions\.json/);
    assert.match(importSrc, /concept_en: String\(row\.concept_en/);
    const nextCfg = fs.readFileSync(
      new URL('../next.config.ts', import.meta.url),
      'utf8',
    );
    assert.match(nextCfg, /outputFileTracingIncludes/);
    assert.match(nextCfg, /work-deck/);
    assert.match(nextCfg, /style-anchor-object|content\/v2\/assets/);
  });
});
