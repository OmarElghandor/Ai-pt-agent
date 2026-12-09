import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CoreItemsFile } from '../lib/v2/generation/lesson/coreItems';
import {
  buildFreqRankMap,
  buildPalavrasSet,
  buildWeightRows,
  buildWorkDeckPoolWeightRows,
  topPrioritiesAreEssential,
  computeWeight,
  CUSTOM_ONLY_WEIGHT,
  lookupFreqRank,
  reuseCountForItem,
  weightOrDefault,
} from '../lib/v2/weights';

function miniFile(extraLaterRecycle = false): CoreItemsFile {
  return {
    version: 1,
    lang: 'pt-PT',
    days: [
      {
        day: 1,
        is_story: false,
        recycle_ids: [],
        core_items: [
          {
            id: 'verb.precisar',
            kind: 'verb',
            tl: 'precisar',
            eg: 'يحتاج',
            priority: 'essential',
          },
          {
            id: 'phrase.nao_percebi',
            kind: 'phrase',
            tl: 'Não percebi',
            eg: 'مش فاهم',
            priority: 'essential',
          },
          {
            id: 'food.galao',
            kind: 'word',
            tl: 'o galão',
            eg: 'جالون',
            priority: 'situational',
          },
        ],
      },
      {
        day: 2,
        is_story: false,
        recycle_ids: extraLaterRecycle ? ['verb.precisar'] : [],
        core_items: [
          {
            id: 'place.cafe',
            kind: 'word',
            tl: 'o café',
            eg: 'مقهى',
            priority: 'useful',
            uses: extraLaterRecycle ? ['food.galao'] : [],
          },
        ],
      },
    ],
  };
}

describe('v2 item weights · compute (17 §4)', () => {
  it('same input always gives the same weight', () => {
    const input = {
      priority: 'essential' as const,
      freq_rank: 10,
      reuse_count: 4,
      survival: true,
      kind: 'phrase' as const,
    };
    const a = computeWeight(input);
    const b = computeWeight(input);
    assert.deepEqual(a, b);
    // 60 + 20 + 8 + 10 + 5 = 103 → capped 100
    assert.equal(a.weight, 100);
    assert.ok(a.weight_why.includes('essential'));
    assert.ok(a.weight_why.includes('top-500'));
    assert.ok(a.weight_why.includes('survival'));
    assert.ok(a.weight_why.includes('phrase'));
  });

  it('weight never above 100', () => {
    const r = computeWeight({
      priority: 'essential',
      freq_rank: 1,
      reuse_count: 99,
      survival: true,
      kind: 'phrase',
    });
    assert.ok(r.weight <= 100);
  });

  it('empty freq_rank adds 0 frequency points', () => {
    const withRank = computeWeight({
      priority: 'useful',
      freq_rank: 100,
      reuse_count: 0,
      kind: 'word',
    });
    const without = computeWeight({
      priority: 'useful',
      freq_rank: null,
      reuse_count: 0,
      kind: 'word',
    });
    assert.equal(withRank.weight, 35 + 20);
    assert.equal(without.weight, 35);
    assert.ok(!without.weight_why.some((w) => w.startsWith('top-')));
  });
});

describe('v2 item weights · freq + reuse + rows', () => {
  it('item not in list gets empty freq_rank and is flagged', () => {
    const rows = buildWeightRows({
      file: miniFile(),
      freqMap: buildFreqRankMap([{ word: 'ser', rank: 1 }]),
    });
    const galao = rows.find((r) => r.item_id === 'food.galao');
    assert.ok(galao);
    assert.equal(galao!.freq_rank, null);
    assert.equal(galao!.needs_review, true);
  });

  it('lookup uses head word for articles', () => {
    const map = buildFreqRankMap([{ word: 'galão', rank: 900 }]);
    assert.equal(lookupFreqRank('o galão', map), 900);
  });

  it('phrase lookup uses rarest content word', () => {
    const map = buildFreqRankMap([
      { word: 'bom', rank: 50 },
      { word: 'dia', rank: 200 },
    ]);
    assert.equal(lookupFreqRank('Bom dia!', map), 200);
  });

  it('1000-palavras fallback gives +6 band and clears review flag', () => {
    const rows = buildWeightRows({
      file: miniFile(),
      freqMap: new Map(),
      palavrasSet: buildPalavrasSet([{ tl: 'o galão', freq_heads: ['galão'] }]),
    });
    const galao = rows.find((r) => r.item_id === 'food.galao')!;
    assert.equal(galao.freq_rank, null);
    assert.equal(galao.needs_review, false);
    assert.equal(galao.weight, 15 + 6); // situational + top-3000 band
    assert.ok(galao.weight_why.includes('in-1000-palavras'));
  });

  it('adding a later lesson that recycles an item raises its weight', () => {
    const before = buildWeightRows({ file: miniFile(false) });
    const after = buildWeightRows({ file: miniFile(true) });
    const p0 = before.find((r) => r.item_id === 'verb.precisar')!;
    const p1 = after.find((r) => r.item_id === 'verb.precisar')!;
    assert.equal(p0.reuse_count, 0);
    assert.equal(p1.reuse_count, 1);
    assert.ok(p1.weight > p0.weight);

    const g0 = before.find((r) => r.item_id === 'food.galao')!;
    const g1 = after.find((r) => r.item_id === 'food.galao')!;
    assert.equal(g1.reuse_count, 1);
    assert.ok(g1.weight > g0.weight);
  });

  it('reuseCountForItem counts distinct later days only', () => {
    const file = miniFile(true);
    assert.equal(
      reuseCountForItem('verb.precisar', 1, file.days),
      1,
    );
  });

  it('empty freq map flags every row', () => {
    const rows = buildWeightRows({ file: miniFile() });
    assert.ok(rows.length >= 3);
    assert.ok(rows.every((r) => r.needs_review && r.freq_rank == null));
  });
});

describe('v2 item weights · custom default', () => {
  it('learner custom with no stored row uses weight 30', () => {
    assert.equal(weightOrDefault('ugc.pt-PT.chuva.noun', null), 30);
    assert.equal(weightOrDefault('food.cheese', null), 30);
  });

  it('stored weight wins (official work-deck pool ugc after T2)', () => {
    assert.equal(weightOrDefault('ugc.pt-PT.chuva.noun', 90), 90);
    assert.equal(weightOrDefault('food.cheese', 75), 75);
  });
});

describe('v2 item weights · work deck pool (20 T2)', () => {
  it('essential + survival phrase scores higher than a situational noun', () => {
    const rows = buildWorkDeckPoolWeightRows({
      coreIds: new Set(),
      items: [
        {
          id: 'ugc.pt-PT.não percebi..phrase',
          tl: 'Não percebi.',
          pos: 'phrase',
          priority: 'essential',
          survival: true,
          status: 'official',
          source: 'work_deck',
        },
        {
          id: 'ugc.pt-PT.chave.noun',
          tl: 'a chave',
          pos: 'noun',
          priority: 'situational',
          survival: false,
          status: 'official',
          source: 'work_deck',
        },
      ],
    });
    const phrase = rows.find((r) => r.tl.includes('percebi'))!;
    const noun = rows.find((r) => r.tl.includes('chave'))!;
    assert.ok(phrase.weight > noun.weight);
    // essential 60 + survival 10 + phrase 5 = 75
    assert.equal(phrase.weight, 75);
    assert.equal(noun.weight, 15);
  });

  it('work-deck items are never forced to 30 unless parts sum to it', () => {
    const rows = buildWorkDeckPoolWeightRows({
      coreIds: new Set(),
      items: [
        {
          id: 'ugc.pt-PT.fazer.verb',
          tl: 'fazer',
          pos: 'verb',
          priority: 'essential',
          status: 'official',
          source: 'work_deck',
        },
        {
          id: 'ugc.pt-PT.x.noun',
          tl: 'o x',
          pos: 'noun',
          priority: 'useful',
          status: 'official',
          source: 'work_deck',
        },
      ],
    });
    assert.ok(rows.every((r) => r.weight !== 30 || r.priority === 'useful'));
    assert.equal(rows.find((r) => r.tl === 'fazer')!.weight, 60);
    assert.equal(rows.find((r) => r.tl === 'o x')!.weight, 35);
  });

  it('skips learner custom and core-matched ids', () => {
    const rows = buildWorkDeckPoolWeightRows({
      coreIds: new Set(['verb.fazer']),
      items: [
        {
          id: 'verb.fazer',
          tl: 'fazer',
          pos: 'verb',
          priority: 'essential',
          status: 'official',
          source: 'work_deck',
        },
        {
          id: 'ugc.pt-PT.chuva.noun',
          tl: 'a chuva',
          pos: 'noun',
          priority: 'useful',
          status: 'custom',
          source: 'custom',
        },
        {
          id: 'ugc.pt-PT.parafuso.noun',
          tl: 'o parafuso',
          pos: 'noun',
          priority: 'situational',
          status: 'official',
          source: 'work_deck',
        },
      ],
    });
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.item_id, 'ugc.pt-PT.parafuso.noun');
  });

  it('same input always gives the same weight', () => {
    const input = {
      coreIds: new Set<string>(),
      items: [
        {
          id: 'ugc.pt-PT.cuidado.phrase',
          tl: 'Cuidado!',
          pos: 'phrase' as const,
          priority: 'essential' as const,
          survival: true,
          status: 'official',
          source: 'work_deck',
        },
      ],
    };
    const a = buildWorkDeckPoolWeightRows(input);
    const b = buildWorkDeckPoolWeightRows(input);
    assert.deepEqual(a, b);
  });
});

describe('v2 item weights · vocab levels pool (21 L2)', () => {
  it('weights vocab_levels official pool with the same formula', () => {
    const rows = buildWorkDeckPoolWeightRows({
      coreIds: new Set(),
      items: [
        {
          id: 'ugc.pt-PT.olá.phrase',
          tl: 'olá',
          pos: 'phrase',
          priority: 'essential',
          status: 'official',
          source: 'vocab_levels',
        },
        {
          id: 'ugc.pt-PT.talvez.phrase',
          tl: 'talvez',
          pos: 'phrase',
          priority: 'situational',
          status: 'official',
          source: 'vocab_levels',
        },
      ],
    });
    assert.equal(rows.length, 2);
    assert.equal(rows[0]!.priority, 'essential');
    assert.ok(rows[0]!.weight >= 60);
    assert.ok(rows[0]!.weight > rows[1]!.weight);
  });

  it('each level top 20 by weight are essential when essentials fill the top', () => {
    const items = [];
    for (let i = 0; i < 25; i++) {
      items.push({
        id: `ugc.pt-PT.ess${i}.phrase`,
        tl: `ess${i}`,
        pos: 'phrase' as const,
        priority: 'essential' as const,
        status: 'official',
        source: 'vocab_levels',
      });
    }
    for (let i = 0; i < 10; i++) {
      items.push({
        id: `ugc.pt-PT.sit${i}.noun`,
        tl: `sit${i}`,
        pos: 'noun' as const,
        priority: 'situational' as const,
        status: 'official',
        source: 'vocab_levels',
      });
    }
    const rows = buildWorkDeckPoolWeightRows({
      coreIds: new Set(),
      items,
    });
    const levelIds = new Set(items.map((x) => x.id));
    assert.equal(topPrioritiesAreEssential(rows, levelIds, 20), true);
    assert.equal(
      rows.filter((r) => levelIds.has(r.item_id)).slice(0, 20).every(
        (r) => r.priority === 'essential',
      ),
      true,
    );
  });

  it('skips learner custom even when mixed with vocab_levels', () => {
    const rows = buildWorkDeckPoolWeightRows({
      coreIds: new Set(),
      items: [
        {
          id: 'ugc.pt-PT.mine.noun',
          tl: 'mine',
          pos: 'noun',
          priority: 'essential',
          status: 'custom',
          source: 'custom',
        },
        {
          id: 'ugc.pt-PT.bom-dia.phrase',
          tl: 'bom dia',
          pos: 'phrase',
          priority: 'essential',
          status: 'official',
          source: 'vocab_levels',
        },
      ],
    });
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.item_id, 'ugc.pt-PT.bom-dia.phrase');
  });
});
